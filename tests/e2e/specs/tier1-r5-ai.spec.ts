import type { Page } from '@playwright/test';
import { expect, test } from '../harness/fixtures.ts';
import type {
  AiStreamEvent,
  AppSettingsDto,
  ChatMessageDto,
  ChatSessionDto,
  DownloadProgressEvent,
  InlineAiResultDto,
  LlamaServerStatusDto,
  LocalModelDto,
  NoteSearchResultDto,
  PageDetailDto,
  ProviderKeyStatusDto,
  StrategicGoalWithAnalyticsDto,
  TaskDto,
} from '../harness/tauri-ipc-mock.ts';

interface InvokeErrorResult {
  code: string;
  message: string;
}

interface ChannelInvokeResult<TResult = unknown, TEvent = unknown> {
  ok: boolean;
  result?: TResult;
  error?: { code?: string; message?: string };
  events: TEvent[];
  channelAutoCleaned: boolean;
  remainingCallbacks: number;
}

async function invokeExpectError(
  page: Page,
  cmd: string,
  args: Record<string, unknown> = {},
): Promise<InvokeErrorResult> {
  const res = await page.evaluate(
    async ({ command, payload }) => {
      const internals = (
        window as unknown as {
          __TAURI_INTERNALS__: {
            invoke: (c: string, a?: Record<string, unknown>) => Promise<unknown>;
          };
        }
      ).__TAURI_INTERNALS__;
      try {
        const value = await internals.invoke(command, payload);
        return { ok: true as const, value };
      } catch (err) {
        return {
          ok: false as const,
          error: err as { code?: string; message?: string },
        };
      }
    },
    { command: cmd, payload: args },
  );
  expect(res.ok, `Expected IPC command ${cmd} to fail, but it succeeded`).toBe(false);
  const failed = res as {
    ok: false;
    error: { code?: string; message?: string };
  };
  return {
    code: String(failed.error?.code ?? ''),
    message: String(failed.error?.message ?? ''),
  };
}

async function invokeWithChannel<TResult = unknown, TEvent = unknown>(
  page: Page,
  cmd: string,
  args: Record<string, unknown> = {},
): Promise<ChannelInvokeResult<TResult, TEvent>> {
  return page.evaluate(
    async ({ command, payload }) => {
      const internals = (
        window as unknown as {
          __TAURI_INTERNALS__: {
            invoke: (c: string, a?: Record<string, unknown>) => Promise<unknown>;
            transformCallback: (cb: (data: unknown) => void, once?: boolean) => number;
            unregisterCallback: (id: number) => void;
            callbacks: Map<number, unknown>;
          };
        }
      ).__TAURI_INTERNALS__;

      const beforeCallbacks = internals.callbacks.size;
      const events: unknown[] = [];
      let nextIndex = 0;
      const pending: Record<number, unknown> = {};
      let endIndex: number | undefined;
      let cbId = 0;

      cbId = internals.transformCallback((raw: unknown) => {
        if (raw && typeof raw === 'object' && 'index' in raw) {
          const env = raw as { index: number; end?: boolean; message?: unknown };
          if ('end' in env) {
            if (env.index === nextIndex) {
              internals.unregisterCallback(cbId);
            } else {
              endIndex = env.index;
            }
            return;
          }
          if (env.index === nextIndex) {
            events.push(env.message);
            nextIndex += 1;
            while (nextIndex in pending) {
              events.push(pending[nextIndex]);
              delete pending[nextIndex];
              nextIndex += 1;
            }
            if (nextIndex === endIndex) {
              internals.unregisterCallback(cbId);
            }
          } else {
            pending[env.index] = env.message;
          }
          return;
        }
        events.push(raw);
      });

      try {
        const result = await internals.invoke(command, {
          ...payload,
          channel: `__CHANNEL__:${cbId}`,
        });
        const channelAutoCleaned = !internals.callbacks.has(cbId);
        if (!channelAutoCleaned) {
          internals.unregisterCallback(cbId);
        }
        return {
          ok: true,
          result,
          events,
          channelAutoCleaned,
          remainingCallbacks: internals.callbacks.size - beforeCallbacks,
        };
      } catch (err) {
        const channelAutoCleaned = !internals.callbacks.has(cbId);
        if (!channelAutoCleaned) {
          internals.unregisterCallback(cbId);
        }
        return {
          ok: false,
          error: err as { code?: string; message?: string },
          events,
          channelAutoCleaned,
          remainingCallbacks: internals.callbacks.size - beforeCallbacks,
        };
      }
    },
    { command: cmd, payload: args },
  ) as Promise<ChannelInvokeResult<TResult, TEvent>>;
}

test.describe('Tier 1 — R5 AI Keyring, Local Sidecar, Auto-Router & Agentic Tools', () => {
  test.beforeEach(async ({ lumina, ipcBridge }) => {
    await lumina.goto();
    await ipcBridge.reset({ clock: '2026-05-04T10:00:00Z' });
  });

  // ---------------------------------------------------------------------------
  // F15: Credential Manager (keyring), llama-server Sidecar & GGUF Registry
  // ---------------------------------------------------------------------------

  test('[T1-F15-01] Keyring CRUD stores and deletes keys for all 4 providers without raw key leakage', async ({
    ipcBridge,
  }) => {
    const initial = await ipcBridge.invoke<ProviderKeyStatusDto[]>(
      'get_provider_key_statuses',
    );
    expect(initial).toHaveLength(4);
    expect(initial.every((s) => s.configured === false)).toBe(true);

    const secrets: Record<ProviderKeyStatusDto['provider'], string> = {
      gemini: 'AIza-secret-gemini-101',
      openrouter: 'sk-or-secret-202',
      nvidia_nim: 'nvapi-secret-303',
      xai_grok: 'xai-secret-404',
    };

    for (const [provider, api_key] of Object.entries(secrets)) {
      await ipcBridge.invoke('set_provider_api_key', { provider, api_key });
    }

    const configured = await ipcBridge.invoke<ProviderKeyStatusDto[]>(
      'get_provider_key_statuses',
    );
    expect(configured).toEqual([
      { provider: 'gemini', configured: true },
      { provider: 'openrouter', configured: true },
      { provider: 'nvidia_nim', configured: true },
      { provider: 'xai_grok', configured: true },
    ]);

    const serialized = JSON.stringify(configured);
    for (const secret of Object.values(secrets)) {
      expect(serialized).not.toContain(secret);
    }

    await ipcBridge.invoke('delete_provider_api_key', { provider: 'openrouter' });
    await ipcBridge.invoke('delete_provider_api_key', { provider: 'xai_grok' });

    const afterDelete = await ipcBridge.invoke<ProviderKeyStatusDto[]>(
      'get_provider_key_statuses',
    );
    expect(afterDelete).toEqual([
      { provider: 'gemini', configured: true },
      { provider: 'openrouter', configured: false },
      { provider: 'nvidia_nim', configured: true },
      { provider: 'xai_grok', configured: false },
    ]);
  });

  test('[T1-F15-02] GGUF import and directory scan validate magic header and index model metadata', async ({
    ipcBridge,
  }) => {
    const importedPath = 'C:/Users/Test/AppData/Roaming/LuminaFlow/models/llama-3.2-3b-fast.gguf';
    await ipcBridge.registerVirtualFile(importedPath, [
      0x47, 0x47, 0x55, 0x46, 0x03, 0x00, 0x00, 0x00,
    ]);

    const imported = await ipcBridge.invoke<LocalModelDto>('import_local_model', {
      file_path: importedPath,
      capability_tag: 'fast',
      family: 'llama',
    });
    expect(imported.name).toBe('llama-3.2-3b-fast');
    expect(imported.family).toBe('llama');
    expect(imported.capability_tag).toBe('fast');
    expect(imported.size_bytes).toBe(8);
    expect(imported.is_active).toBe(true);

    const scannedPath = 'C:/Users/Test/AppData/Roaming/LuminaFlow/models/mistral-7b-instruct.gguf';
    await ipcBridge.registerVirtualFile(scannedPath, [
      0x47, 0x47, 0x55, 0x46, 0x03, 0x00, 0x00, 0x01, 0x02, 0x03,
    ]);

    const scanned = await ipcBridge.invoke<LocalModelDto[]>('scan_local_models_dir');
    expect(scanned).toHaveLength(2);
    expect(scanned.some((m) => m.name === 'llama-3.2-3b-fast')).toBe(true);
    expect(scanned.some((m) => m.name === 'mistral-7b-instruct' && m.size_bytes === 10)).toBe(true);
  });

  test('[T1-F15-03] set_active_local_model switches active model and delete_local_model removes models cleanly', async ({
    ipcBridge,
  }) => {
    const p1 = 'C:/models/llama-fast.gguf';
    const p2 = 'C:/models/lfm3-general.gguf';
    await ipcBridge.registerVirtualFile(p1, [0x47, 0x47, 0x55, 0x46, 0x01]);
    await ipcBridge.registerVirtualFile(p2, [0x47, 0x47, 0x55, 0x46, 0x02]);

    const m1 = await ipcBridge.invoke<LocalModelDto>('import_local_model', {
      file_path: p1,
      capability_tag: 'fast',
      family: 'llama',
    });
    const m2 = await ipcBridge.invoke<LocalModelDto>('import_local_model', {
      file_path: p2,
      capability_tag: 'general',
      family: 'lfm3',
    });

    const statusInitial = await ipcBridge.invoke<LlamaServerStatusDto>(
      'get_llama_server_status',
    );
    expect(statusInitial.active_model_id).toBe(m1.id);

    await ipcBridge.invoke('set_active_local_model', { id: m2.id });

    const listAfterSwitch = await ipcBridge.invoke<LocalModelDto[]>('list_local_models');
    expect(listAfterSwitch.find((m) => m.id === m1.id)?.is_active).toBe(false);
    expect(listAfterSwitch.find((m) => m.id === m2.id)?.is_active).toBe(true);

    const statusAfterSwitch = await ipcBridge.invoke<LlamaServerStatusDto>(
      'get_llama_server_status',
    );
    expect(statusAfterSwitch.active_model_id).toBe(m2.id);

    await ipcBridge.invoke('delete_local_model', { id: m1.id });
    const listAfterDelete = await ipcBridge.invoke<LocalModelDto[]>('list_local_models');
    expect(listAfterDelete).toHaveLength(1);
    expect(listAfterDelete[0].id).toBe(m2.id);
    expect(listAfterDelete[0].is_active).toBe(true);
  });

  test('[T1-F15-04] provision_llama_server streams ordered DownloadProgressEvent stages over Channel and SseMockServer serves release zip', async ({
    page,
    sseMock,
  }) => {
    const releasesRes = await fetch(
      `${sseMock.getUrl()}/repos/ggml-org/llama.cpp/releases`,
    );
    expect(releasesRes.status).toBe(200);
    const releases = (await releasesRes.json()) as Array<{
      tag_name: string;
      assets: Array<{ name: string; browser_download_url: string }>;
    }>;
    expect(releases.length).toBeGreaterThan(0);
    const cpuAsset = releases[0].assets.find((a) => a.name.includes('win-cpu-x64.zip'));
    expect(cpuAsset).toBeDefined();

    const zipRes = await fetch(cpuAsset!.browser_download_url);
    expect(zipRes.status).toBe(200);
    const zipBytes = new Uint8Array(await zipRes.arrayBuffer());
    expect(zipBytes[0]).toBe(0x50); // 'P'
    expect(zipBytes[1]).toBe(0x4b); // 'K'
    expect(Buffer.from(zipBytes).toString('utf8')).toContain('llama-server.exe');

    const streamRes = await invokeWithChannel<LlamaServerStatusDto, DownloadProgressEvent>(
      page,
      'provision_llama_server',
      { variant: 'cpu' },
    );
    expect(streamRes.ok).toBe(true);
    expect(streamRes.channelAutoCleaned).toBe(true);
    expect(streamRes.remainingCallbacks).toBe(0);
    expect(streamRes.events.map((e) => e.stage)).toEqual([
      'resolving',
      'downloading',
      'extracting',
      'completed',
    ]);
    for (let i = 1; i < streamRes.events.length; i += 1) {
      expect(streamRes.events[i].percentage).toBeGreaterThanOrEqual(
        streamRes.events[i - 1].percentage,
      );
    }
    expect(streamRes.events[streamRes.events.length - 1].percentage).toBe(100);
    expect(streamRes.result?.binary_installed).toBe(true);
    expect(streamRes.result?.binary_path).toContain('llama-server.exe');
  });

  test('[T1-F15-05] start_llama_server runs on configured port with active model and stop_llama_server halts cleanly', async ({
    page,
    ipcBridge,
  }) => {
    await ipcBridge.invoke('update_settings', {
      patch: { llama_server_port: 18080 },
    });

    const prov = await invokeWithChannel<LlamaServerStatusDto, DownloadProgressEvent>(
      page,
      'provision_llama_server',
      { variant: 'cpu' },
    );
    expect(prov.ok).toBe(true);

    const modelPath = 'C:/models/qwen-coder.gguf';
    await ipcBridge.registerVirtualFile(modelPath, [0x47, 0x47, 0x55, 0x46, 0x03]);
    const model = await ipcBridge.invoke<LocalModelDto>('import_local_model', {
      file_path: modelPath,
      capability_tag: 'coding',
      family: 'custom',
    });

    const started = await ipcBridge.invoke<LlamaServerStatusDto>('start_llama_server', {
      model_id: model.id,
    });
    expect(started.running).toBe(true);
    expect(started.port).toBe(18080);
    expect(started.active_model_id).toBe(model.id);

    const stopped = await ipcBridge.invoke<LlamaServerStatusDto>('stop_llama_server');
    expect(stopped.running).toBe(false);
    expect(stopped.binary_installed).toBe(true);
    expect(stopped.active_model_id).toBe(model.id);
  });

  // ---------------------------------------------------------------------------
  // F16: Zero-Picker Hybrid AI Auto-Router, Toggles, SSE & Circuit Breaker
  // ---------------------------------------------------------------------------

  test('[T1-F16-01] AI Chat has zero manual model picker, exposes both local toggles, and logo starts idle', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.navigate('chat');
    await expect(page.getByTestId('workspace-chat')).toBeVisible();
    await expect(page.getByTestId('workspace-chat').locator('select')).toHaveCount(0);
    await expect(page.getByTestId('toggle-enable-local-models')).toBeVisible();
    await expect(page.getByTestId('toggle-enable-only-local-models')).toBeVisible();
    expect(await lumina.getLogoState()).toBe('idle');

    await page.getByTestId('toggle-enable-local-models').click();
    await expect
      .poll(async () => {
        const s = await ipcBridge.invoke<AppSettingsDto>('get_settings');
        return s.enable_local_models;
      })
      .toBe(true);

    await lumina.navigate('settings');
    await expect(page.getByTestId('workspace-settings')).toBeVisible();
    await expect(page.getByTestId('toggle-enable-local-models')).toBeVisible();
    await expect(page.getByTestId('toggle-enable-only-local-models')).toBeVisible();
    await expect(page.getByTestId('toggle-enable-local-models')).toBeChecked();
  });

  test('[T1-F16-02] IntentClassifier routes Coding, Reasoning, Fast, and General prompts accurately', async ({
    page,
    ipcBridge,
  }) => {
    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'gemini',
      api_key: 'mock-gemini-key',
    });
    const session = await ipcBridge.invoke<ChatSessionDto>('create_chat_session', {
      title: 'Intent Classification Test',
    });

    const cases: Array<{
      prompt: string;
      expectedIntent: 'Coding' | 'Reasoning' | 'Fast' | 'General';
    }> = [
      {
        prompt: 'Refactor this Rust SQL query function to fix the bug',
        expectedIntent: 'Coding',
      },
      {
        prompt: 'Analyze the architectural tradeoffs and design a roadmap for our Q3 strategy',
        expectedIntent: 'Reasoning',
      },
      {
        prompt: 'Summarize this paragraph in one bullet',
        expectedIntent: 'Fast',
      },
      {
        prompt: 'Create a list of note and task categories for my weekly review',
        expectedIntent: 'General',
      },
    ];

    for (const tc of cases) {
      const res = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
        page,
        'send_chat_message',
        {
          session_id: session.id,
          prompt: tc.prompt,
        },
      );
      expect(res.ok).toBe(true);
      expect(res.channelAutoCleaned).toBe(true);
      expect(res.remainingCallbacks).toBe(0);

      const routeEvt = res.events.find(
        (e): e is Extract<AiStreamEvent, { type: 'route_selected' }> =>
          e.type === 'route_selected',
      );
      expect(routeEvt?.intent).toBe(tc.expectedIntent);
      expect(res.result?.intent).toBe(tc.expectedIntent);
    }

    const messages = await ipcBridge.invoke<ChatMessageDto[]>('get_chat_messages', {
      session_id: session.id,
    });
    const assistantIntents = messages
      .filter((m) => m.role === 'assistant')
      .map((m) => m.intent);
    expect(assistantIntents).toEqual(['Coding', 'Reasoning', 'Fast', 'General']);
  });

  test('[T1-F16-03] Hybrid auto-router sends Fast intent to local llama-server and Coding/Reasoning to cloud', async ({
    page,
    ipcBridge,
  }) => {
    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'gemini',
      api_key: 'mock-gemini-key',
    });
    await invokeWithChannel(page, 'provision_llama_server', { variant: 'cpu' });
    const modelPath = 'C:/models/llama-3.2-1b-fast.gguf';
    await ipcBridge.registerVirtualFile(modelPath, [0x47, 0x47, 0x55, 0x46, 0x01]);
    await ipcBridge.invoke('import_local_model', {
      file_path: modelPath,
      capability_tag: 'fast',
      family: 'llama',
    });
    await ipcBridge.invoke('start_llama_server');
    await ipcBridge.invoke('update_settings', {
      patch: { enable_local_models: true, enable_only_local_models: false },
    });

    const session = await ipcBridge.invoke<ChatSessionDto>('create_chat_session', {
      title: 'Hybrid Routing',
    });

    const fastRes = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      { session_id: session.id, prompt: 'Shorten this quick status update' },
    );
    expect(fastRes.ok).toBe(true);
    expect(fastRes.result?.provider).toBe('llama_server');
    expect(fastRes.result?.is_local).toBe(true);
    expect(fastRes.result?.intent).toBe('Fast');

    const codingRes = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      { session_id: session.id, prompt: 'Debug this TypeScript compiler error' },
    );
    expect(codingRes.ok).toBe(true);
    expect(codingRes.result?.provider).toBe('gemini');
    expect(codingRes.result?.is_local).toBe(false);
    expect(codingRes.result?.intent).toBe('Coding');

    const reasonRes = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      {
        session_id: session.id,
        prompt: 'Analyze the tradeoffs between SQLite WAL and client-server Postgres',
      },
    );
    expect(reasonRes.ok).toBe(true);
    expect(reasonRes.result?.provider).toBe('gemini');
    expect(reasonRes.result?.is_local).toBe(false);
    expect(reasonRes.result?.intent).toBe('Reasoning');
  });

  test('[T1-F16-04] Channel streaming delivers route_selected -> text_delta -> done and SseMockServer emits Gemini & OpenAI SSE', async ({
    page,
    ipcBridge,
    sseMock,
  }) => {
    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'gemini',
      api_key: 'mock-gemini-key',
    });
    const session = await ipcBridge.invoke<ChatSessionDto>('create_chat_session', {
      title: 'SSE Streaming',
    });
    await ipcBridge.setNextAiResponse({
      chunks: ['Stream ', 'chunk ', 'alpha.'],
    });

    const streamRes = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      { session_id: session.id, prompt: 'Hello stream' },
    );
    expect(streamRes.ok).toBe(true);
    expect(streamRes.channelAutoCleaned).toBe(true);
    expect(streamRes.remainingCallbacks).toBe(0);
    expect(streamRes.events.map((e) => e.type)).toEqual([
      'route_selected',
      'text_delta',
      'text_delta',
      'text_delta',
      'done',
    ]);
    const doneEvt = streamRes.events[4] as Extract<AiStreamEvent, { type: 'done' }>;
    expect(doneEvt.full_text).toBe('Stream chunk alpha.');
    expect(streamRes.result?.content).toBe('Stream chunk alpha.');

    sseMock.enqueueResponse({ textChunks: ['Gem1', 'Gem2'], format: 'gemini' });
    const gemRes = await fetch(
      `${sseMock.getUrl()}/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: 'hi' }] }] }),
      },
    );
    expect(gemRes.status).toBe(200);
    const gemText = await gemRes.text();
    expect(gemText).toContain('Gem1');
    expect(gemText).toContain('Gem2');
    expect(gemText).toContain('"finishReason":"STOP"');

    sseMock.enqueueResponse({ textChunks: ['Oai1', 'Oai2'], format: 'openai' });
    const oaiRes = await fetch(`${sseMock.getUrl()}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'gpt-4o-mini', stream: true, messages: [] }),
    });
    expect(oaiRes.status).toBe(200);
    const oaiText = await oaiRes.text();
    expect(oaiText).toContain('Oai1');
    expect(oaiText).toContain('Oai2');
    expect(oaiText).toContain('data: [DONE]');
  });

  test('[T1-F16-05] Circuit Breaker trips gemini to Open on 429 and fails over to openrouter', async ({
    page,
    ipcBridge,
  }) => {
    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'gemini',
      api_key: 'mock-gemini-key',
    });
    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'openrouter',
      api_key: 'mock-openrouter-key',
    });

    await ipcBridge.injectFault('gemini', {
      kind: 'http_error',
      status: 429,
      message: 'Rate limit exceeded',
    });

    const session = await ipcBridge.invoke<ChatSessionDto>('create_chat_session', {
      title: 'Circuit Breaker Failover',
    });

    const res = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      { session_id: session.id, prompt: 'Analyze deployment health' },
    );
    expect(res.ok).toBe(true);
    expect(res.channelAutoCleaned).toBe(true);
    expect(res.remainingCallbacks).toBe(0);

    const routeEvt = res.events.find(
      (e): e is Extract<AiStreamEvent, { type: 'route_selected' }> =>
        e.type === 'route_selected',
    );
    expect(routeEvt?.provider).toBe('openrouter');
    expect(res.result?.provider).toBe('openrouter');

    const gemBreaker = await ipcBridge.getCircuitBreakerState('gemini');
    expect(gemBreaker.state).toBe('Open');
    expect(gemBreaker.consecutive_failures).toBe(1);
    expect(gemBreaker.cooldown_secs).toBe(15);

    const orBreaker = await ipcBridge.getCircuitBreakerState('openrouter');
    expect(orBreaker.state).toBe('Closed');
  });

  // ---------------------------------------------------------------------------
  // F17: 8 Agentic Workspace Tools & Persistent AI Chat Sessions
  // ---------------------------------------------------------------------------

  test('[T1-F17-01] Chat session CRUD sorts newest first and delete_chat_session cascades messages', async ({
    page,
    ipcBridge,
  }) => {
    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'gemini',
      api_key: 'mock-gemini-key',
    });
    const nb = await ipcBridge.invoke<{ id: string }>('create_notebook', {
      title: 'Work',
    });
    const sec = await ipcBridge.invoke<{ id: string }>('create_section', {
      notebook_id: nb.id,
      title: 'Specs',
    });
    const note = await ipcBridge.invoke<{ id: string }>('create_page', {
      section_id: sec.id,
      title: 'API Design',
    });

    await ipcBridge.setClock('2026-05-04T10:00:00Z');
    const s1 = await ipcBridge.invoke<ChatSessionDto>('create_chat_session', {
      title: 'Session One',
      context_type: 'note',
      context_id: note.id,
    });
    expect(s1.context_type).toBe('note');
    expect(s1.context_id).toBe(note.id);

    await ipcBridge.setClock('2026-05-04T10:05:00Z');
    const s2 = await ipcBridge.invoke<ChatSessionDto>('create_chat_session', {
      title: 'Session Two',
    });

    await ipcBridge.setClock('2026-05-04T10:10:00Z');
    const msgRes = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      { session_id: s1.id, prompt: 'Summarize this API note' },
    );
    expect(msgRes.ok).toBe(true);

    const sessions = await ipcBridge.invoke<ChatSessionDto[]>('list_chat_sessions');
    expect(sessions.map((s) => s.id)).toEqual([s1.id, s2.id]);

    const messages = await ipcBridge.invoke<ChatMessageDto[]>('get_chat_messages', {
      session_id: s1.id,
    });
    expect(messages).toHaveLength(2);
    expect(messages[0].role).toBe('user');
    expect(messages[1].role).toBe('assistant');

    await ipcBridge.invoke('delete_chat_session', { session_id: s1.id });
    const remainingSessions = await ipcBridge.invoke<ChatSessionDto[]>(
      'list_chat_sessions',
    );
    expect(remainingSessions.map((s) => s.id)).toEqual([s2.id]);

    const err = await invokeExpectError(page, 'get_chat_messages', {
      session_id: s1.id,
    });
    expect(err.code).toBe('NOT_FOUND');
  });

  test('[T1-F17-02] Task agentic tools (create_task, update_task, list_tasks, complete_task) mutate tasks and linked goal +1 progress', async ({
    page,
    ipcBridge,
  }) => {
    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'gemini',
      api_key: 'mock-gemini-key',
    });
    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: {
          title: 'Solve 5 LeetCode problems',
          cadence: 'weekly',
          target_count: 5,
          unit: 'problems',
        },
      },
    );
    const session = await ipcBridge.invoke<ChatSessionDto>('create_chat_session', {
      title: 'Task Agent',
    });

    await ipcBridge.queueToolCall('create_task', {
      title: 'Solve Coin Change DP',
      priority: 1,
      strategic_goal_id: goal.id,
    });
    const turn1 = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      { session_id: session.id, prompt: 'Create a LeetCode task linked to my goal' },
    );
    expect(turn1.ok).toBe(true);
    expect(turn1.channelAutoCleaned).toBe(true);
    expect(turn1.remainingCallbacks).toBe(0);

    const createResultEvt = turn1.events.find(
      (e): e is Extract<AiStreamEvent, { type: 'tool_result' }> =>
        e.type === 'tool_result' && e.tool_name === 'create_task',
    );
    expect(createResultEvt?.is_error).toBe(false);
    const createdTask = createResultEvt?.result as TaskDto;
    expect(createdTask.title).toBe('Solve Coin Change DP');

    await ipcBridge.queueToolCall('update_task', {
      id: createdTask.id,
      priority: 2,
      notes: 'Use bottom-up 1D DP array',
    });
    await ipcBridge.queueToolCall('list_tasks', { smart_view: 'all' });
    await ipcBridge.queueToolCall('complete_task', {
      id: createdTask.id,
      completed: true,
    });

    const turn2 = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      {
        session_id: session.id,
        prompt: 'Update notes, list tasks, and complete the Coin Change task',
      },
    );
    expect(turn2.ok).toBe(true);
    expect(turn2.channelAutoCleaned).toBe(true);
    expect(turn2.remainingCallbacks).toBe(0);

    const toolCalls = turn2.events.filter((e) => e.type === 'tool_call');
    const toolResults = turn2.events.filter(
      (e): e is Extract<AiStreamEvent, { type: 'tool_result' }> =>
        e.type === 'tool_result',
    );
    expect(toolCalls).toHaveLength(3);
    expect(toolResults).toHaveLength(3);
    expect(toolResults.every((r) => r.is_error === false)).toBe(true);

    const tasksAfter = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
      include_completed: true,
    });
    const finalTask = tasksAfter.find((t) => t.id === createdTask.id);
    expect(finalTask?.priority).toBe(2);
    expect(finalTask?.notes).toBe('Use bottom-up 1D DP array');
    expect(finalTask?.status).toBe('done');

    const analytics = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto['analytics']>(
      'get_goal_analytics',
      { goal_id: goal.id },
    );
    expect(analytics.pace.actual).toBe(1);
  });

  test('[T1-F17-03] Note & Goal agentic tools (create_note, append_to_note, search_notes, create_strategic_goal) persist mutations', async ({
    page,
    ipcBridge,
  }) => {
    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'gemini',
      api_key: 'mock-gemini-key',
    });
    const nb = await ipcBridge.invoke<{ id: string }>('create_notebook', {
      title: 'Engineering',
    });
    const sec = await ipcBridge.invoke<{ id: string }>('create_section', {
      notebook_id: nb.id,
      title: 'ADRs',
    });
    const session = await ipcBridge.invoke<ChatSessionDto>('create_chat_session', {
      title: 'Notes & Goals Agent',
    });

    await ipcBridge.queueToolCall('create_note', {
      section_id: sec.id,
      title: 'SQLite WAL ADR',
      markdown_body: 'Initial decision on WAL mode and FTS5.',
      tags: ['adr', 'sqlite'],
    });
    await ipcBridge.queueToolCall('create_strategic_goal', {
      title: 'Publish 4 ADRs',
      cadence: 'monthly',
      target_count: 4,
      unit: 'adrs',
    });

    const turn1 = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      { session_id: session.id, prompt: 'Create an ADR note and monthly goal' },
    );
    expect(turn1.ok).toBe(true);

    const noteResult = turn1.events.find(
      (e): e is Extract<AiStreamEvent, { type: 'tool_result' }> =>
        e.type === 'tool_result' && e.tool_name === 'create_note',
    );
    expect(noteResult?.is_error).toBe(false);
    const createdPageId = (noteResult?.result as { page_id: string }).page_id;

    const goalResult = turn1.events.find(
      (e): e is Extract<AiStreamEvent, { type: 'tool_result' }> =>
        e.type === 'tool_result' && e.tool_name === 'create_strategic_goal',
    );
    expect(goalResult?.is_error).toBe(false);

    await ipcBridge.queueToolCall('append_to_note', {
      page_id: createdPageId,
      markdown_body: 'Benchmark confirmed 5x read concurrency.',
    });
    await ipcBridge.queueToolCall('search_notes', {
      query: 'concurrency',
    });

    const turn2 = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      { session_id: session.id, prompt: 'Append benchmark and search notes' },
    );
    expect(turn2.ok).toBe(true);
    expect(turn2.channelAutoCleaned).toBe(true);
    expect(turn2.remainingCallbacks).toBe(0);

    const searchResultEvt = turn2.events.find(
      (e): e is Extract<AiStreamEvent, { type: 'tool_result' }> =>
        e.type === 'tool_result' && e.tool_name === 'search_notes',
    );
    expect(searchResultEvt?.is_error).toBe(false);
    const searchHits = (searchResultEvt?.result as { results: NoteSearchResultDto[] }).results;
    expect(searchHits.some((r) => r.page_id === createdPageId)).toBe(true);

    const pageDetail = await ipcBridge.invoke<PageDetailDto>('get_page', {
      id: createdPageId,
    });
    expect(pageDetail.plain_text).toContain('Benchmark confirmed 5x read concurrency.');
    expect(pageDetail.tags).toEqual(['adr', 'sqlite']);

    const goals = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto[]>(
      'list_strategic_goals',
    );
    expect(goals.some((g) => g.title === 'Publish 4 ADRs' && g.target_count === 4)).toBe(
      true,
    );
  });

  test('[T1-F17-04] run_inline_ai_action streams rewrite and summarize over Channel cleanly', async ({
    page,
    ipcBridge,
  }) => {
    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'gemini',
      api_key: 'mock-gemini-key',
    });

    const rewriteRes = await invokeWithChannel<InlineAiResultDto, AiStreamEvent>(
      page,
      'run_inline_ai_action',
      {
        action: 'rewrite',
        text: 'Rough meeting draft notes for Friday sprint kickoff.',
      },
    );
    expect(rewriteRes.ok).toBe(true);
    expect(rewriteRes.channelAutoCleaned).toBe(true);
    expect(rewriteRes.remainingCallbacks).toBe(0);
    expect(rewriteRes.events.map((e) => e.type)).toEqual([
      'route_selected',
      'text_delta',
      'done',
    ]);
    expect(rewriteRes.result?.action).toBe('rewrite');
    expect(rewriteRes.result?.output_text.length).toBeGreaterThan(0);
    expect(rewriteRes.result?.created_tasks).toEqual([]);

    const summarizeRes = await invokeWithChannel<InlineAiResultDto, AiStreamEvent>(
      page,
      'run_inline_ai_action',
      {
        action: 'summarize',
        text: 'Architecture document covering hybrid local GGUF routing and exponential circuit breakers.',
      },
    );
    expect(summarizeRes.ok).toBe(true);
    expect(summarizeRes.channelAutoCleaned).toBe(true);
    expect(summarizeRes.remainingCallbacks).toBe(0);
    expect(summarizeRes.result?.action).toBe('summarize');
    expect(summarizeRes.result?.output_text.length).toBeGreaterThan(0);
  });

  test('[T1-F17-05] run_inline_ai_action extract_todos parses bullet items and persists tactical tasks', async ({
    page,
    ipcBridge,
  }) => {
    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'gemini',
      api_key: 'mock-gemini-key',
    });

    const extractRes = await invokeWithChannel<InlineAiResultDto, AiStreamEvent>(
      page,
      'run_inline_ai_action',
      {
        action: 'extract_todos',
        text: '- Review PR #42\n- [ ] Write unit tests\n* Deploy staging build',
      },
    );
    expect(extractRes.ok).toBe(true);
    expect(extractRes.channelAutoCleaned).toBe(true);
    expect(extractRes.remainingCallbacks).toBe(0);
    expect(extractRes.result?.action).toBe('extract_todos');
    expect(extractRes.result?.created_tasks).toHaveLength(3);
    expect(extractRes.result?.created_tasks.map((t) => t.title)).toEqual([
      'Review PR #42',
      'Write unit tests',
      'Deploy staging build',
    ]);

    const tasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
      include_completed: true,
    });
    expect(tasks.map((t) => t.title)).toEqual(
      expect.arrayContaining([
        'Review PR #42',
        'Write unit tests',
        'Deploy staging build',
      ]),
    );
  });
});
