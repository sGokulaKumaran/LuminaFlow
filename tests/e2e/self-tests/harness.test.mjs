import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

import {
  formatBrowserDiagnosticMessage,
  resolvePlaywrightBrowserLaunchOptions,
  resolvePlaywrightBrowserLaunchWithDiagnostics,
} from '../harness/browser.ts';
import { MockAppServer } from '../harness/mock-app-server.ts';
import { SseMockServer } from '../harness/sse-mock-server.ts';
import {
  TAURI_IPC_MOCK_INIT_SCRIPT,
  createTauriIpcMockRuntime,
} from '../harness/tauri-ipc-mock.ts';
import { buildTierGrep, parseCliArgs } from '../scripts/run-e2e.mjs';
import {
  Channel as TauriChannel,
  invoke as tauriCoreInvoke,
} from '../../../node_modules/@tauri-apps/api/core.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const e2eRoot = path.resolve(__dirname, '..');

function createFakeChannel(runtime, onMessage) {
  let nextIndex = 0;
  const pending = {};
  let endIndex;
  const cbId = runtime.tauriInternals.transformCallback((raw) => {
    if (raw && typeof raw === 'object' && 'index' in raw) {
      const idx = raw.index;
      if ('end' in raw) {
        if (idx === nextIndex) runtime.tauriInternals.unregisterCallback(cbId);
        else endIndex = idx;
        return;
      }
      if (idx === nextIndex) {
        onMessage(raw.message);
        nextIndex += 1;
        while (nextIndex in pending) {
          onMessage(pending[nextIndex]);
          delete pending[nextIndex];
          nextIndex += 1;
        }
        if (nextIndex === endIndex) {
          runtime.tauriInternals.unregisterCallback(cbId);
        }
      } else {
        pending[idx] = raw.message;
      }
      return;
    }
    onMessage(raw);
  });
  return `__CHANNEL__:${cbId}`;
}

test('browser.ts: resolves executablePath, PLAYWRIGHT_CHANNEL, cache, chrome, msedge, and fallback', () => {
  const execOpt = resolvePlaywrightBrowserLaunchOptions({
    env: { PLAYWRIGHT_EXECUTABLE_PATH: 'C:\\custom\\browser.exe' },
    platform: 'win32',
  });
  assert.deepEqual(execOpt, { executablePath: 'C:\\custom\\browser.exe' });

  const chanOpt = resolvePlaywrightBrowserLaunchOptions({
    env: { PLAYWRIGHT_CHANNEL: 'msedge' },
    platform: 'win32',
  });
  assert.deepEqual(chanOpt, { channel: 'msedge' });

  const bundledOpt = resolvePlaywrightBrowserLaunchOptions({
    env: { PLAYWRIGHT_CHANNEL: 'bundled' },
    platform: 'win32',
  });
  assert.deepEqual(bundledOpt, {});

  const cacheOpt = resolvePlaywrightBrowserLaunchWithDiagnostics({
    env: { LOCALAPPDATA: 'C:\\Users\\dev\\AppData\\Local' },
    platform: 'win32',
    fsExists: (p) => p === 'C:\\Users\\dev\\AppData\\Local\\ms-playwright',
    readdir: () => ['chromium-1155'],
  });
  assert.equal(cacheOpt.strategy, 'playwright_cache');
  assert.deepEqual(cacheOpt.options, {});

  const chromeOpt = resolvePlaywrightBrowserLaunchWithDiagnostics({
    env: { LOCALAPPDATA: 'C:\\Users\\dev\\AppData\\Local' },
    platform: 'win32',
    fsExists: (p) =>
      p === 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    readdir: () => [],
  });
  assert.equal(chromeOpt.strategy, 'system_chrome');
  assert.deepEqual(chromeOpt.options, { channel: 'chrome' });

  const edgeOpt = resolvePlaywrightBrowserLaunchWithDiagnostics({
    env: { LOCALAPPDATA: 'C:\\Users\\dev\\AppData\\Local' },
    platform: 'win32',
    fsExists: (p) =>
      p === 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    readdir: () => [],
  });
  assert.equal(edgeOpt.strategy, 'system_edge');
  assert.deepEqual(edgeOpt.options, { channel: 'msedge' });

  const fallbackDiag = resolvePlaywrightBrowserLaunchWithDiagnostics({
    env: {},
    platform: 'win32',
    fsExists: () => false,
    readdir: () => [],
  });
  assert.equal(fallbackDiag.strategy, 'fallback');
  assert.deepEqual(fallbackDiag.options, {});
  assert.match(formatBrowserDiagnosticMessage({ env: {}, fsExists: () => false }), /fallback/);
});

test('sse-mock-server.ts: health, Gemini SSE, OpenAI SSE + tool_calls + split UTF-8, GitHub releases, and fault queue', async () => {
  const server = new SseMockServer();
  const { url } = await server.start();

  try {
    // 1. /health
    const healthRes = await fetch(`${url}/health`);
    assert.equal(healthRes.status, 200);
    assert.equal((await healthRes.json()).ok, true);

    // 2. Gemini missing ?alt=sse -> 400
    const badGemini = await fetch(`${url}/v1beta/models/gemini-2.5-flash:streamGenerateContent`, {
      method: 'POST',
      body: '{}',
    });
    assert.equal(badGemini.status, 400);

    // 3. Gemini text + functionCall SSE
    server.enqueueResponse({
      textChunks: ['Hello ', 'Gemini'],
      toolCalls: [{ name: 'create_task', arguments: { title: 'Test task' } }],
    });
    const gemRes = await fetch(
      `${url}/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse`,
      { method: 'POST', body: JSON.stringify({ contents: [] }) },
    );
    assert.equal(gemRes.status, 200);
    const gemText = await gemRes.text();
    assert.match(gemText, /"text":"Hello "/);
    assert.match(gemText, /"functionCall":\{"name":"create_task"/);
    assert.match(gemText, /"finishReason":"STOP"/);

    // 4. OpenAI SSE + tool_calls + [DONE] + split multi-byte UTF-8
    const emojiPayload = '🚀 LuminaFlow — café';
    const sampleJson = JSON.stringify({
      id: 'chatcmpl-mock',
      object: 'chat.completion.chunk',
      choices: [{ index: 0, delta: { content: emojiPayload }, finish_reason: null }],
    });
    const ssePrefix = Buffer.from(`data: ${sampleJson}\n\n`, 'utf8');
    const rocketIdx = ssePrefix.indexOf(Buffer.from('🚀', 'utf8'));
    server.enqueueResponse({
      textChunks: [emojiPayload],
      toolCalls: [{ name: 'list_tasks', arguments: { smart_view: 'today' } }],
      splitUtf8AtBytes: [rocketIdx + 2, rocketIdx + 3, ssePrefix.length - 4],
    });
    const oaiRes = await fetch(`${url}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'gpt-4o-mini', stream: true }),
    });
    assert.equal(oaiRes.status, 200);
    const oaiBuf = Buffer.from(await oaiRes.arrayBuffer());
    const oaiText = oaiBuf.toString('utf8');
    assert.ok(!oaiText.includes('\uFFFD'), 'Multi-byte UTF-8 split should not corrupt characters');
    assert.ok(oaiText.includes(emojiPayload));
    assert.match(oaiText, /"tool_calls"/);
    assert.match(oaiText, /data: \[DONE\]/);

    // 5. GitHub releases + mock zip download
    const relRes = await fetch(`${url}/repos/ggml-org/llama.cpp/releases`);
    assert.equal(relRes.status, 200);
    const releases = await relRes.json();
    assert.equal(releases[0].tag_name, 'b4800');
    const dlRes = await fetch(releases[0].assets[0].browser_download_url);
    assert.equal(dlRes.status, 200);
    const dlBuf = Buffer.from(await dlRes.arrayBuffer());
    assert.equal(dlBuf[0], 0x50); // 'P'
    assert.equal(dlBuf[1], 0x4b); // 'K'

    // 6. Fault queue (429, 500, 401, timeout, drop_mid_stream)
    server.enqueueFault({ kind: 'http_error', status: 429, retryAfter: 15 });
    server.enqueueFault({ kind: 'http_error', status: 500 });
    server.enqueueFault({ kind: 'http_error', status: 401 });
    server.enqueueFault({ kind: 'timeout', delayMs: 60 });

    const f429 = await fetch(`${url}/v1/chat/completions`, { method: 'POST', body: '{}' });
    assert.equal(f429.status, 429);
    assert.equal(f429.headers.get('retry-after'), '15');

    const f500 = await fetch(`${url}/v1/chat/completions`, { method: 'POST', body: '{}' });
    assert.equal(f500.status, 500);

    const f401 = await fetch(`${url}/v1/chat/completions`, { method: 'POST', body: '{}' });
    assert.equal(f401.status, 401);

    const fTimeout = await fetch(`${url}/v1/chat/completions`, { method: 'POST', body: '{}' });
    assert.equal(fTimeout.status, 504);

    assert.ok(server.getRequests().length >= 8);
  } finally {
    await server.stop();
  }
});

test('tauri-ipc-mock.ts: init script guard + VM execution + event bus + param normalization', async () => {
  // Existing __TAURI_INTERNALS__ must NEVER be overwritten
  const sentinel = { invoke: async () => 'real-tauri' };
  const existingCtx = {
    window: { __TAURI_INTERNALS__: sentinel },
    setTimeout,
    clearTimeout,
    Promise,
  };
  existingCtx.globalThis = existingCtx;
  vm.runInNewContext(TAURI_IPC_MOCK_INIT_SCRIPT, existingCtx);
  assert.equal(existingCtx.window.__TAURI_INTERNALS__, sentinel);

  // Fresh sandbox initializes mock internals & bridge
  const freshCtx = {
    window: {},
    setTimeout,
    clearTimeout,
    Promise,
  };
  freshCtx.globalThis = freshCtx;
  vm.runInNewContext(TAURI_IPC_MOCK_INIT_SCRIPT, freshCtx);
  assert.equal(freshCtx.window.isTauri, true);
  assert.equal(typeof freshCtx.window.__TAURI_INTERNALS__.invoke, 'function');
  assert.equal(
    typeof freshCtx.window.__TAURI_EVENT_PLUGIN_INTERNALS__.unregisterListener,
    'function',
  );
  assert.equal(typeof freshCtx.window.__LUMINA_TEST_BRIDGE__.reset, 'function');

  // Event listen / emit / unlisten
  const rt = createTauriIpcMockRuntime();
  const received = [];
  const cbId = rt.tauriInternals.transformCallback((evt) => received.push(evt));
  const eventId = await rt.invoke('plugin:event|listen', {
    event: 'tray://quick-add-task',
    target: { kind: 'Any' },
    handler: cbId,
  });
  await rt.bridge.emitTrayQuickAdd();
  assert.equal(received.length, 1);
  assert.equal(received[0].event, 'tray://quick-add-task');

  rt.eventPluginInternals.unregisterListener('tray://quick-add-task', eventId);
  await rt.invoke('plugin:event|unlisten', {
    event: 'tray://quick-add-task',
    eventId,
  });
  await rt.bridge.emitTrayQuickAdd();
  assert.equal(received.length, 1);

  // camelCase vs snake_case normalization
  const nb = await rt.invoke('create_notebook', { title: 'Work' });
  const sec = await rt.invoke('create_section', { notebookId: nb.id, title: 'Design' });
  const listedSecs = await rt.invoke('list_sections', { notebook_id: nb.id });
  assert.equal(listedSecs.length, 1);
  assert.equal(listedSecs[0].id, sec.id);
});

test('tauri-ipc-mock.ts: Notes hierarchy, cycles, cascade delete, FTS5 sanitization, GFM & JSON export', async () => {
  const rt = createTauriIpcMockRuntime();
  const nb = await rt.invoke('create_notebook', { title: 'Engineering' });
  const sec = await rt.invoke('create_section', { notebook_id: nb.id, title: 'Specs' });
  const p1 = await rt.invoke('create_page', {
    section_id: sec.id,
    title: 'Root Architecture',
    content_json: JSON.stringify({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Overview' }] },
        {
          type: 'codeBlock',
          attrs: { language: 'md' },
          content: [{ type: 'text', text: 'Nested ```fence``` inside code' }],
        },
        {
          type: 'callout',
          attrs: { variant: 'warning' },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Careful with FTS5' }] }],
        },
        {
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              attrs: { checked: true },
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ship M1' }] }],
            },
          ],
        },
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Key | Val' }] }] },
                { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Notes' }] }] },
              ],
            },
            {
              type: 'tableRow',
              content: [
                { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A | B' }] }] },
                { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'OK' }] }] },
              ],
            },
          ],
        },
      ],
    }),
    plain_text: 'C++ foo:bar architecture notes',
  });
  const p2 = await rt.invoke('create_page', {
    section_id: sec.id,
    parent_page_id: p1.id,
    title: 'Child Page',
    plain_text: 'Child details',
  });

  // Self-parent and cycle rejection
  await assert.rejects(
    () => rt.invoke('update_page', { id: p1.id, parent_page_id: p1.id }),
    (err) => err.code === 'VALIDATION_ERROR',
  );
  await assert.rejects(
    () => rt.invoke('update_page', { id: p1.id, parent_page_id: p2.id }),
    (err) => err.code === 'VALIDATION_ERROR',
  );

  // Tags & FTS5 sanitization
  await rt.invoke('set_page_tags', { page_id: p1.id, tags: ['Rust', 'rust', 'FTS5'] });
  const allTags = await rt.invoke('list_all_tags');
  assert.equal(allTags.length, 2);

  assert.deepEqual(await rt.invoke('search_notes', { query: '   ' }), []);
  const hits = await rt.invoke('search_notes', {
    query: 'C++ "foo:bar" OR AND NOT NEAR * -architecture',
  });
  assert.equal(hits.length, 1);
  assert.equal(hits[0].page_id, p1.id);

  // Markdown & JSON export
  const mdExport = await rt.invoke('export_notes', {
    scope: 'page',
    id: p1.id,
    format: 'markdown',
  });
  assert.match(mdExport.content, /````md/);
  assert.match(mdExport.content, /> \[!WARNING\]/);
  assert.match(mdExport.content, /- \[x\] Ship M1/);
  assert.match(mdExport.content, /Key \\\| Val/);

  const jsonExport = await rt.invoke('export_notes', {
    scope: 'notebook',
    id: nb.id,
    format: 'json',
  });
  assert.equal(JSON.parse(jsonExport.content).scope, 'notebook');

  // Recursive cascade delete
  await rt.invoke('delete_page', { id: p1.id });
  const remaining = await rt.invoke('list_pages', { section_id: sec.id });
  assert.equal(remaining.length, 0);
});

test('tauri-ipc-mock.ts: To-Do Smart Views, subtasks, +1 auto-checkin idempotency/reversal, pace zero-div & heatmap', async () => {
  const rt = createTauriIpcMockRuntime({ clock: '2026-05-04T00:00:00Z' }); // Exact Monday 00:00 UTC start of week

  const goal = await rt.invoke('create_strategic_goal', {
    input: {
      title: 'Finish 3 LeetCode/week',
      cadence: 'weekly',
      target_count: 3,
      unit: 'problems',
    },
  });
  assert.equal(goal.analytics.pace.expected, 0);
  assert.equal(goal.analytics.pace.status, 'On Track');

  const inboxTask = await rt.invoke('create_task', {
    input: { title: 'Inbox item', priority: 2 },
  });
  const todayTask = await rt.invoke('create_task', {
    input: {
      title: 'Solve DP problem',
      due_at: '2026-05-04T17:00:00Z',
      project_name: 'Interview',
      strategic_goal_id: goal.id,
    },
  });
  const upcomingTask = await rt.invoke('create_task', {
    input: {
      title: 'Next week task',
      due_at: '2026-05-12T10:00:00Z',
    },
  });

  assert.equal((await rt.invoke('list_tasks', { smart_view: 'inbox' })).length, 1);
  assert.equal((await rt.invoke('list_tasks', { smart_view: 'today' })).length, 1);
  assert.equal((await rt.invoke('list_tasks', { smart_view: 'upcoming' })).length, 1);
  assert.equal((await rt.invoke('list_tasks', { smart_view: 'projects' })).length, 1);
  assert.ok(inboxTask.is_inbox && !upcomingTask.is_inbox);

  // Subtasks
  const sub = await rt.invoke('create_subtask', { task_id: todayTask.id, title: 'Write tests' });
  const toggledSub = await rt.invoke('toggle_subtask', { id: sub.id, is_completed: true });
  assert.equal(toggledSub.is_completed, true);

  // Complete twice -> idempotent +1 only
  const c1 = await rt.invoke('complete_task', { id: todayTask.id, completed: true });
  assert.equal(c1.goal_progress.pace.actual, 1);
  assert.equal(c1.goal_progress.pace.status, 'Ahead');
  const c2 = await rt.invoke('complete_task', { id: todayTask.id, completed: true });
  assert.equal(c2.goal_progress.pace.actual, 1);

  // Uncomplete -> reverses +1
  const u1 = await rt.invoke('complete_task', { id: todayTask.id, completed: false });
  assert.equal(u1.goal_progress.pace.actual, 0);

  // update_task status transition mirrors complete_task
  await rt.invoke('update_task', { id: todayTask.id, input: { status: 'done' } });
  const analyticsAfterDone = await rt.invoke('get_goal_analytics', {
    goal_id: goal.id,
    periods: 4,
    heatmap_weeks: 4,
  });
  assert.equal(analyticsAfterDone.pace.actual, 1);
  assert.equal(analyticsAfterDone.period_series.length, 4);
  assert.equal(analyticsAfterDone.heatmap.length, 28);
  assert.ok(analyticsAfterDone.heatmap.some((cell) => cell.level >= 1));
});

test('tauri-ipc-mock.ts: Quiet Hours wraparound and idempotent scheduler ticks', async () => {
  const rt = createTauriIpcMockRuntime({
    clock: '2026-05-04T23:30:00Z',
    settings: {
      quiet_hours_enabled: true,
      quiet_hours_start: '22:00',
      quiet_hours_end: '08:00',
      due_soon_minutes: 15,
    },
  });

  await rt.invoke('create_task', {
    input: {
      title: 'Late reminder',
      reminder_at: '2026-05-04T23:15:00Z',
    },
  });
  await rt.invoke('create_task', {
    input: {
      title: 'Morning due task',
      due_at: '2026-05-05T08:10:00Z',
    },
  });

  // 23:30 -> inside 22:00-08:00 Quiet Hours -> suppressed
  const tick1 = rt.bridge.runSchedulerTick();
  assert.equal(tick1.length, 1);
  assert.equal(tick1[0].category, 'reminder');
  assert.equal(tick1[0].suppressed, true);

  // Repeat tick -> idempotent, does not re-fire
  assert.equal(rt.bridge.runSchedulerTick().length, 0);

  // 02:15 -> still inside Quiet Hours
  rt.bridge.setClock('2026-05-05T02:15:00Z');
  await rt.invoke('create_task', {
    input: {
      title: 'Night reminder',
      reminder_at: '2026-05-05T02:00:00Z',
    },
  });
  const tickNight = rt.bridge.runSchedulerTick();
  assert.equal(tickNight[0].suppressed, true);

  // 08:00 -> boundary outside Quiet Hours -> allowed!
  rt.bridge.setClock('2026-05-05T08:00:00Z');
  const tickMorning = rt.bridge.runSchedulerTick();
  assert.equal(tickMorning.length, 1);
  assert.equal(tickMorning[0].category, 'due_soon');
  assert.equal(tickMorning[0].suppressed, false);
});

test('tauri-ipc-mock.ts: Keyring, GGUF magic check, llama-server Channel, Router, CircuitBreaker & 8 tools', async () => {
  const rt = createTauriIpcMockRuntime({ clock: '2026-05-04T12:00:00Z' });

  // Keyring CRUD
  await rt.invoke('set_provider_api_key', { provider: 'gemini', api_key: 'secret-gem' });
  await rt.invoke('set_provider_api_key', { provider: 'openrouter', api_key: 'secret-or' });
  const statuses = await rt.invoke('get_provider_key_statuses');
  assert.equal(statuses.find((s) => s.provider === 'gemini').configured, true);
  assert.equal(statuses.find((s) => s.provider === 'xai_grok').configured, false);

  // GGUF magic header check
  rt.bridge.registerVirtualFile('C:\\models\\fake.gguf', 'NOT_GGUF_DATA');
  await assert.rejects(
    () => rt.invoke('import_local_model', { file_path: 'C:\\models\\fake.gguf' }),
    (err) => err.code === 'VALIDATION_ERROR',
  );
  rt.bridge.registerVirtualFile('C:\\models\\qwen-fast.gguf', [0x47, 0x47, 0x55, 0x46, 1, 0, 0, 0]);
  const model = await rt.invoke('import_local_model', {
    file_path: 'C:\\models\\qwen-fast.gguf',
    capability_tag: 'fast',
    family: 'llama',
  });
  assert.equal(model.name, 'qwen-fast');

  // llama-server start fails before provisioning
  await assert.rejects(
    () => rt.invoke('start_llama_server'),
    (err) => err.code === 'SIDECAR_NOT_INSTALLED',
  );

  // Provision streams DownloadProgressEvent over Tauri v2 Channel
  const dlEvents = [];
  const dlChan = createFakeChannel(rt, (msg) => dlEvents.push(msg));
  const provStatus = await rt.invoke('provision_llama_server', {
    variant: 'cpu',
    channel: dlChan,
  });
  assert.equal(provStatus.binary_installed, true);
  assert.equal(dlEvents.map((e) => e.stage).join(','), 'resolving,downloading,extracting,completed');

  const started = await rt.invoke('start_llama_server', { model_id: model.id });
  assert.equal(started.running, true);

  // Enable Only Local Models fails closed when stopped
  await rt.invoke('stop_llama_server');
  await rt.invoke('update_settings', { patch: { enable_only_local_models: true } });
  const session = await rt.invoke('create_chat_session', { title: 'Agent Session' });
  await assert.rejects(
    () =>
      rt.invoke('send_chat_message', {
        session_id: session.id,
        prompt: 'Hi',
        channel: createFakeChannel(rt, () => {}),
      }),
    (err) => err.code === 'LOCAL_ONLY_UNAVAILABLE',
  );

  // CircuitBreaker exponential backoff & failover
  await rt.invoke('update_settings', {
    patch: { enable_only_local_models: false, enable_local_models: true },
  });
  rt.bridge.injectFault('gemini', { kind: 'http_error', status: 429 });
  const cbEvents = [];
  await rt.invoke('send_chat_message', {
    session_id: session.id,
    prompt: 'Analyze tradeoffs for database architecture and scalability strategy',
    channel: createFakeChannel(rt, (e) => cbEvents.push(e)),
  });
  const gemBreaker = rt.bridge.getCircuitBreakerState('gemini');
  assert.equal(gemBreaker.state, 'Open');
  assert.equal(gemBreaker.cooldown_secs, 15);
  assert.equal(cbEvents.find((e) => e.type === 'route_selected').provider, 'openrouter');

  // Advance clock 15s -> HalfOpen -> fail again -> 30s cooldown
  rt.bridge.setClock('2026-05-04T12:00:15Z');
  assert.equal(rt.bridge.getCircuitBreakerState('gemini').state, 'HalfOpen');
  rt.bridge.injectFault('gemini', { kind: 'http_error', status: 500 });
  await rt.invoke('send_chat_message', {
    session_id: session.id,
    prompt: 'Refactor this rust function for sql schema',
    channel: createFakeChannel(rt, () => {}),
  });
  assert.equal(rt.bridge.getCircuitBreakerState('gemini').cooldown_secs, 30);

  // 401 auth failure throws AUTH_ERROR without tripping circuit breaker
  await rt.invoke('delete_provider_api_key', { provider: 'openrouter' });
  rt.bridge.setClock('2026-05-04T12:01:00Z');
  rt.bridge.injectFault('gemini', { kind: 'http_error', status: 401 });
  await assert.rejects(
    () =>
      rt.invoke('send_chat_message', {
        session_id: session.id,
        prompt: 'Refactor rust code',
        channel: createFakeChannel(rt, () => {}),
      }),
    (err) => err.code === 'AUTH_ERROR',
  );

  // All 8 agentic tools mutate mock DB cleanly
  await rt.invoke('set_provider_api_key', { provider: 'openrouter', api_key: 'ok' });
  rt.bridge.setNextAiResponse({
    text: 'Created goal and note.',
    toolCalls: [
      { name: 'create_strategic_goal', arguments: { title: 'Ship E2E', cadence: 'weekly', target_count: 5 } },
      { name: 'create_note', arguments: { title: 'Tool Note', markdown_body: 'Initial line' } },
    ],
  });
  const toolEvents1 = [];
  await rt.invoke('send_chat_message', {
    session_id: session.id,
    prompt: 'Create goal and note',
    channel: createFakeChannel(rt, (e) => toolEvents1.push(e)),
  });
  const createdGoal = toolEvents1.find((e) => e.type === 'tool_result' && e.tool_name === 'create_strategic_goal').result;
  const createdNote = toolEvents1.find((e) => e.type === 'tool_result' && e.tool_name === 'create_note').result;

  rt.bridge.setNextAiResponse({
    text: 'Created and completed task.',
    toolCalls: [
      { name: 'create_task', arguments: { title: 'Write tool tests', strategic_goal_id: createdGoal.id } },
    ],
  });
  const toolEvents2 = [];
  await rt.invoke('send_chat_message', {
    session_id: session.id,
    prompt: 'Create linked task',
    channel: createFakeChannel(rt, (e) => toolEvents2.push(e)),
  });
  const createdTask = toolEvents2.find((e) => e.type === 'tool_result' && e.tool_name === 'create_task').result;

  rt.bridge.setNextAiResponse({
    text: 'Executed remaining workspace tools.',
    toolCalls: [
      { name: 'update_task', arguments: { task_id: createdTask.id, priority: 1 } },
      { name: 'list_tasks', arguments: { smart_view: 'all' } },
      { name: 'complete_task', arguments: { task_id: createdTask.id, completed: true } },
      { name: 'append_to_note', arguments: { page_id: createdNote.page_id, markdown_body: 'Appended line' } },
      { name: 'search_notes', arguments: { query: 'Appended' } },
    ],
  });
  const toolEvents3 = [];
  const assistantMsg = await rt.invoke('send_chat_message', {
    session_id: session.id,
    prompt: 'Run remaining workspace tools',
    channel: createFakeChannel(rt, (e) => toolEvents3.push(e)),
  });
  const allToolResults = [...toolEvents1, ...toolEvents2, ...toolEvents3].filter(
    (e) => e.type === 'tool_result' && !e.is_error,
  );
  assert.equal(allToolResults.length, 8);
  assert.equal(assistantMsg.content, 'Executed remaining workspace tools.');
  assert.equal((await rt.invoke('get_chat_messages', { session_id: session.id })).length, 12);

  // Inline AI extract_todos
  const inlineRes = await rt.invoke('run_inline_ai_action', {
    action: 'extract_todos',
    text: '- Buy milk\n- Review PR',
    channel: createFakeChannel(rt, () => {}),
  });
  assert.equal(inlineRes.created_tasks.length, 2);
});

test('mock-app-server.ts: serves /health and contract data-testid DOM on 127.0.0.1:0', async () => {
  const srv = new MockAppServer();
  const { url } = await srv.start();
  try {
    const h = await fetch(`${url}/health`);
    assert.equal(h.status, 200);
    const html = await (await fetch(`${url}/`)).text();
    for (const id of [
      'nav-notes',
      'nav-todo',
      'nav-chat',
      'nav-settings',
      'theme-toggle',
      'ai-slide-over',
      'command-palette',
      'quick-add-modal',
      'lumina-logo',
      'toggle-enable-local-models',
      'toggle-enable-only-local-models',
    ]) {
      assert.ok(html.includes(`data-testid="${id}"`), `Missing data-testid="${id}"`);
    }
  } finally {
    await srv.stop();
  }
});

test('scripts/run-e2e.mjs: CLI parsing, --list, invalid --tier, and missing-dist guard', () => {
  assert.equal(buildTierGrep('1'), '\\[T1-');
  assert.equal(buildTierGrep('4'), '\\[T4-');
  assert.equal(buildTierGrep('all'), '\\[T[1-4]-');
  assert.throws(() => parseCliArgs(['--tier=9']), /Invalid --tier/);

  const helpRes = spawnSync(process.execPath, ['scripts/run-e2e.mjs', '--help'], {
    cwd: e2eRoot,
    encoding: 'utf8',
  });
  assert.equal(helpRes.status, 0);
  assert.match(helpRes.stdout, /LuminaFlow E2E Test Runner/);

  const badTierRes = spawnSync(process.execPath, ['scripts/run-e2e.mjs', '--tier=bad'], {
    cwd: e2eRoot,
    encoding: 'utf8',
  });
  assert.notEqual(badTierRes.status, 0);

  // Verify missing dist/ fails fast (never falls back to mock) using a non-built root path
  const missingRoot = path.join(e2eRoot, '__nonexistent_app_root__');
  const missingRes = spawnSync(process.execPath, ['scripts/run-e2e.mjs'], {
    cwd: e2eRoot,
    encoding: 'utf8',
    env: { ...process.env, LUMINAFLOW_APP_ROOT: missingRoot },
  });
  assert.notEqual(missingRes.status, 0);
  assert.match(
    `${missingRes.stderr}\n${missingRes.stdout}`,
    /package\.json not found|build output not found/i,
  );
});

test('sse-mock-server.ts: drop_mid_stream without chunkDelayMs returns HTTP 200, flushes chunks, and terminates mid-stream', async () => {
  const server = new SseMockServer();
  const { url } = await server.start();

  try {
    server.enqueueFault({ kind: 'drop_mid_stream', afterChunks: 1 });
    const res = await fetch(`${url}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'gpt-4o-mini', stream: true }),
    });
    assert.equal(res.status, 200);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let received = '';
    let streamError = null;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        received += decoder.decode(value, { stream: true });
      }
    } catch (err) {
      streamError = err;
    }
    assert.match(received, /"content":"part-0"/);
    assert.ok(streamError !== null, 'Expected mid-stream termination error after part-0');

    server.enqueueFault({ kind: 'drop_mid_stream', afterChunks: 2 });
    const res2 = await fetch(
      `${url}/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse`,
      { method: 'POST', body: '{}' },
    );
    assert.equal(res2.status, 200);
    const reader2 = res2.body.getReader();
    let received2 = '';
    let streamError2 = null;
    try {
      while (true) {
        const { value, done } = await reader2.read();
        if (done) break;
        received2 += decoder.decode(value, { stream: true });
      }
    } catch (err) {
      streamError2 = err;
    }
    assert.match(received2, /"text":"part-0"/);
    assert.match(received2, /"text":"part-1"/);
    assert.ok(streamError2 !== null, 'Expected mid-stream termination error after part-1');
  } finally {
    await server.stop();
  }
});

test('tauri-ipc-mock.ts: real @tauri-apps/api/core Channel delivers ordered envelopes and cleans up callbacks', async () => {
  const rt = createTauriIpcMockRuntime({ clock: '2026-05-04T12:00:00Z' });
  const prevWindow = globalThis.window;
  globalThis.window = { __TAURI_INTERNALS__: rt.tauriInternals };

  try {
    // 1. provision_llama_server via real Channel + invoke
    const dlEvents = [];
    const dlChannel = new TauriChannel((msg) => dlEvents.push(msg));
    assert.equal(rt.tauriInternals.callbacks.size, 1);

    const provStatus = await tauriCoreInvoke('provision_llama_server', {
      variant: 'cpu',
      channel: dlChannel,
    });
    assert.equal(provStatus.binary_installed, true);
    assert.equal(
      dlEvents.map((e) => e.stage).join(','),
      'resolving,downloading,extracting,completed',
    );
    assert.equal(
      rt.tauriInternals.callbacks.size,
      0,
      'Channel callback must be unregistered after stream completion',
    );

    // 2. send_chat_message via real Channel + invoke (multiple sequential streams)
    await tauriCoreInvoke('set_provider_api_key', {
      provider: 'gemini',
      api_key: 'gem-key',
    });
    const session = await tauriCoreInvoke('create_chat_session', {
      title: 'Channel Leak Check',
    });
    const chatEvents = [];
    const chatChannel = new TauriChannel((msg) => chatEvents.push(msg));
    assert.equal(rt.tauriInternals.callbacks.size, 1);

    await tauriCoreInvoke('send_chat_message', {
      session_id: session.id,
      prompt: 'Summarize status',
      channel: chatChannel,
    });
    assert.equal(chatEvents[0].type, 'route_selected');
    assert.equal(chatEvents[chatEvents.length - 1].type, 'done');
    assert.equal(
      rt.tauriInternals.callbacks.size,
      0,
      'Channel callback must not leak across chat stream invocations',
    );

    // 3. Fallback plain { onmessage } mock object continues to work
    const plainEvents = [];
    await rt.invoke('send_chat_message', {
      session_id: session.id,
      prompt: 'Fallback check',
      channel: { onmessage: (evt) => plainEvents.push(evt) },
    });
    assert.equal(plainEvents[0].type, 'route_selected');
    assert.equal(plainEvents[plainEvents.length - 1].type, 'done');
  } finally {
    if (prevWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = prevWindow;
    }
  }
});

test('tauri-ipc-mock.ts: export_notes(scope="page") recursively includes depth-2+ descendants and setClock persists across reload', async () => {
  const rt = createTauriIpcMockRuntime();
  const nb = await rt.invoke('create_notebook', { title: 'DeepTree' });
  const sec = await rt.invoke('create_section', { notebook_id: nb.id, title: 'Notes' });

  const level1 = await rt.invoke('create_page', {
    section_id: sec.id,
    title: 'Level1',
    plain_text: 'Body L1',
  });
  const level2 = await rt.invoke('create_page', {
    section_id: sec.id,
    parent_page_id: level1.id,
    title: 'Level2',
    plain_text: 'Body L2',
  });
  const level3 = await rt.invoke('create_page', {
    section_id: sec.id,
    parent_page_id: level2.id,
    title: 'Level3',
    plain_text: 'Body L3',
  });
  const unrelated = await rt.invoke('create_page', {
    section_id: sec.id,
    title: 'UnrelatedRoot',
    plain_text: 'Should not appear',
  });

  const mdExport = await rt.invoke('export_notes', {
    scope: 'page',
    id: level1.id,
    format: 'markdown',
  });
  const idx1 = mdExport.content.indexOf('# Level1');
  const idx2 = mdExport.content.indexOf('# Level2');
  const idx3 = mdExport.content.indexOf('# Level3');
  assert.ok(idx1 >= 0 && idx2 > idx1 && idx3 > idx2, 'Markdown page export should include Level1 -> Level2 -> Level3 in DFS order');
  assert.equal(mdExport.content.includes(unrelated.title), false);

  const jsonExport = await rt.invoke('export_notes', {
    scope: 'page',
    id: level1.id,
    format: 'json',
  });
  const parsed = JSON.parse(jsonExport.content);
  assert.equal(parsed.page.id, level1.id);
  assert.deepEqual(
    parsed.subpages.map((p) => p.id),
    [level2.id, level3.id],
  );

  // setClock persistence across sessionStorage reload
  const storeMap = new Map();
  const prevStorage = globalThis.sessionStorage;
  globalThis.sessionStorage = {
    getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
    setItem: (k, v) => {
      storeMap.set(k, String(v));
    },
    removeItem: (k) => {
      storeMap.delete(k);
    },
    clear: () => storeMap.clear(),
    key: (i) => Array.from(storeMap.keys())[i] ?? null,
    get length() {
      return storeMap.size;
    },
  };
  try {
    const rtPersist1 = createTauriIpcMockRuntime(undefined, { persistInSession: true });
    rtPersist1.bridge.setClock('2026-06-15T09:30:00Z');
    const rtPersist2 = createTauriIpcMockRuntime(undefined, { persistInSession: true });
    assert.equal(rtPersist2.bridge.getClock(), '2026-06-15T09:30:00Z');
  } finally {
    if (prevStorage === undefined) {
      delete globalThis.sessionStorage;
    } else {
      globalThis.sessionStorage = prevStorage;
    }
  }
});
