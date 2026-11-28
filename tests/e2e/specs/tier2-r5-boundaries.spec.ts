import type { Page } from '@playwright/test';
import { expect, test } from '../harness/fixtures.ts';
import type {
  AiStreamEvent,
  AppSettingsDto,
  ChatMessageDto,
  ChatSessionDto,
  InlineAiResultDto,
  LlamaServerStatusDto,
  LocalModelDto,
  PageDetailDto,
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

test.describe('Tier 2 — R5 AI Boundaries, Faults & Edge Cases', () => {
  test.beforeEach(async ({ lumina, ipcBridge }) => {
    await lumina.goto();
    await ipcBridge.reset({ clock: '2026-05-04T10:00:00Z' });
  });

  // ---------------------------------------------------------------------------
  // F15 Boundaries: Keyring, GGUF Magic, llama-server Lifecycle & Ports
  // ---------------------------------------------------------------------------

  test('[T2-F15-01] [Spec Miner #13] GGUF validation rejects .txt, invalid magic, <4-byte files, and empty path', async ({
    page,
    ipcBridge,
  }) => {
    const emptyErr = await invokeExpectError(page, 'import_local_model', {
      file_path: '   ',
    });
    expect(emptyErr.code).toBe('VALIDATION_ERROR');

    const txtPath = 'C:/models/readme.txt';
    await ipcBridge.registerVirtualFile(txtPath, 'GGUF_IN_TXT');
    const txtErr = await invokeExpectError(page, 'import_local_model', {
      file_path: txtPath,
    });
    expect(txtErr.code).toBe('VALIDATION_ERROR');

    const badMagicPath = 'C:/models/corrupt.gguf';
    await ipcBridge.registerVirtualFile(badMagicPath, 'NOT_GGUF_DATA');
    const badMagicErr = await invokeExpectError(page, 'import_local_model', {
      file_path: badMagicPath,
    });
    expect(badMagicErr.code).toBe('VALIDATION_ERROR');

    const shortPath = 'C:/models/tiny.gguf';
    await ipcBridge.registerVirtualFile(shortPath, [0x47, 0x47, 0x55]);
    const shortErr = await invokeExpectError(page, 'import_local_model', {
      file_path: shortPath,
    });
    expect(shortErr.code).toBe('VALIDATION_ERROR');

    const scanned = await ipcBridge.invoke<LocalModelDto[]>('scan_local_models_dir');
    expect(scanned).toEqual([]);
  });

  test('[T2-F15-02] [Spec Miner #12] llama-server enforces provisioning, model presence, and port boundaries (0 & 70000)', async ({
    page,
    ipcBridge,
  }) => {
    const notInstalledErr = await invokeExpectError(page, 'start_llama_server');
    expect(notInstalledErr.code).toBe('SIDECAR_NOT_INSTALLED');

    const prov = await invokeWithChannel<LlamaServerStatusDto>(
      page,
      'provision_llama_server',
      { variant: 'cpu' },
    );
    expect(prov.ok).toBe(true);

    const noModelErr = await invokeExpectError(page, 'start_llama_server');
    expect(noModelErr.code).toBe('NO_LOCAL_MODEL');

    const portZeroErr = await invokeExpectError(page, 'update_settings', {
      patch: { llama_server_port: 0 },
    });
    expect(portZeroErr.code).toBe('VALIDATION_ERROR');

    const portHighErr = await invokeExpectError(page, 'update_settings', {
      patch: { llama_server_port: 70000 },
    });
    expect(portHighErr.code).toBe('VALIDATION_ERROR');

    await ipcBridge.invoke('update_settings', {
      patch: { llama_server_port: 19090 },
    });
    const modelPath = 'C:/models/valid.gguf';
    await ipcBridge.registerVirtualFile(modelPath, [0x47, 0x47, 0x55, 0x46, 0x01]);
    await ipcBridge.invoke('import_local_model', { file_path: modelPath });

    const started = await ipcBridge.invoke<LlamaServerStatusDto>('start_llama_server');
    expect(started.running).toBe(true);
    expect(started.port).toBe(19090);
  });

  test('[T2-F15-03] Keyring rejects empty/whitespace API keys and unknown provider names', async ({
    page,
  }) => {
    const emptyKeyErr = await invokeExpectError(page, 'set_provider_api_key', {
      provider: 'gemini',
      api_key: '',
    });
    expect(emptyKeyErr.code).toBe('VALIDATION_ERROR');

    const spaceKeyErr = await invokeExpectError(page, 'set_provider_api_key', {
      provider: 'openrouter',
      api_key: '   \t\n  ',
    });
    expect(spaceKeyErr.code).toBe('VALIDATION_ERROR');

    const unknownSetErr = await invokeExpectError(page, 'set_provider_api_key', {
      provider: 'anthropic',
      api_key: 'sk-ant-123',
    });
    expect(unknownSetErr.code).toBe('VALIDATION_ERROR');

    const unknownDelErr = await invokeExpectError(page, 'delete_provider_api_key', {
      provider: 'anthropic',
    });
    expect(unknownDelErr.code).toBe('VALIDATION_ERROR');
  });

  test('[T2-F15-04] Deleting active local model promotes fallback or stops running server; missing model ID throws NOT_FOUND', async ({
    page,
    ipcBridge,
  }) => {
    const missingSetErr = await invokeExpectError(page, 'set_active_local_model', {
      id: 'model-does-not-exist',
    });
    expect(missingSetErr.code).toBe('NOT_FOUND');

    const missingDelErr = await invokeExpectError(page, 'delete_local_model', {
      id: 'model-does-not-exist',
    });
    expect(missingDelErr.code).toBe('NOT_FOUND');

    await invokeWithChannel(page, 'provision_llama_server', { variant: 'cpu' });
    const p1 = 'C:/models/first.gguf';
    const p2 = 'C:/models/second.gguf';
    await ipcBridge.registerVirtualFile(p1, [0x47, 0x47, 0x55, 0x46, 0x01]);
    await ipcBridge.registerVirtualFile(p2, [0x47, 0x47, 0x55, 0x46, 0x02]);

    const m1 = await ipcBridge.invoke<LocalModelDto>('import_local_model', {
      file_path: p1,
    });
    const m2 = await ipcBridge.invoke<LocalModelDto>('import_local_model', {
      file_path: p2,
    });
    await ipcBridge.invoke('start_llama_server', { model_id: m1.id });

    await ipcBridge.invoke('delete_local_model', { id: m1.id });
    const statusAfterFirstDel = await ipcBridge.invoke<LlamaServerStatusDto>(
      'get_llama_server_status',
    );
    expect(statusAfterFirstDel.active_model_id).toBe(m2.id);

    await ipcBridge.invoke('delete_local_model', { id: m2.id });
    const statusAfterLastDel = await ipcBridge.invoke<LlamaServerStatusDto>(
      'get_llama_server_status',
    );
    expect(statusAfterLastDel.active_model_id).toBeNull();
    expect(statusAfterLastDel.running).toBe(false);
  });

  test('[T2-F15-05] Duplicate import_local_model is idempotent across backslash and forward-slash Windows paths', async ({
    ipcBridge,
  }) => {
    const forwardPath = 'C:/Users/Lumina/AppData/Roaming/LuminaFlow/models/custom-q4.gguf';
    const backslashPath = 'C:\\Users\\Lumina\\AppData\\Roaming\\LuminaFlow\\models\\custom-q4.gguf';
    await ipcBridge.registerVirtualFile(forwardPath, [0x47, 0x47, 0x55, 0x46, 0x03]);

    const first = await ipcBridge.invoke<LocalModelDto>('import_local_model', {
      file_path: forwardPath,
      capability_tag: 'general',
      family: 'custom',
    });
    const second = await ipcBridge.invoke<LocalModelDto>('import_local_model', {
      file_path: backslashPath,
      capability_tag: 'general',
      family: 'custom',
    });

    expect(second.id).toBe(first.id);
    const all = await ipcBridge.invoke<LocalModelDto[]>('list_local_models');
    expect(all).toHaveLength(1);
  });

  test('[T2-F15-06] SseMockServer custom GitHub release metadata and zip payload integrity', async ({
    sseMock,
  }) => {
    const healthRes = await fetch(`${sseMock.getUrl()}/health`);
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as { ok: boolean; status: string };
    expect(healthJson.ok).toBe(true);
    expect(healthJson.status).toBe('ok');

    sseMock.setGitHubReleases([
      {
        tag_name: 'b4999',
        name: 'llama.cpp b4999',
        prerelease: false,
        assets: [
          {
            name: 'llama-b4999-bin-win-vulkan-x64.zip',
            browser_download_url: `${sseMock.getUrl()}/downloads/llama-b4999-bin-win-vulkan-x64.zip`,
            size: 4096,
            content_type: 'application/zip',
          },
        ],
      },
    ]);

    const relRes = await fetch(`${sseMock.getUrl()}/github/releases`);
    expect(relRes.status).toBe(200);
    const rels = (await relRes.json()) as Array<{
      tag_name: string;
      assets: Array<{ name: string; browser_download_url: string }>;
    }>;
    expect(rels).toHaveLength(1);
    expect(rels[0].tag_name).toBe('b4999');

    const assetRes = await fetch(rels[0].assets[0].browser_download_url);
    expect(assetRes.status).toBe(200);
    expect(assetRes.headers.get('content-type')).toBe('application/zip');
    const buf = Buffer.from(await assetRes.arrayBuffer());
    expect(buf.readUInt32LE(0)).toBe(0x04034b50); // PKZIP local file header
    expect(buf.toString('utf8')).toContain('llama-server.exe');
    expect(buf.toString('utf8')).toContain('llama-b4999-bin-win-vulkan-x64.zip');
  });

  // ---------------------------------------------------------------------------
  // F16 Boundaries: Local-Only Fail-Closed, Zero-Picker Sync, SSE UTF-8/Drop, Breaker
  // ---------------------------------------------------------------------------

  test('[T2-F16-01] [Spec Miner #8] Enable Only Local Models fails closed with LOCAL_ONLY_UNAVAILABLE when sidecar stopped even with cloud keys', async ({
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
    await ipcBridge.invoke('update_settings', {
      patch: {
        enable_local_models: true,
        enable_only_local_models: true,
      },
    });

    const session = await ipcBridge.invoke<ChatSessionDto>('create_chat_session', {
      title: 'Local-Only Fail Closed',
    });

    const failed = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      {
        session_id: session.id,
        prompt: 'Analyze my private architecture notes',
      },
    );
    expect(failed.ok).toBe(false);
    expect(failed.error?.code).toBe('LOCAL_ONLY_UNAVAILABLE');
    expect(failed.channelAutoCleaned).toBe(true);
    expect(failed.remainingCallbacks).toBe(0);
    expect(failed.events).toEqual([
      expect.objectContaining({
        type: 'error',
        code: 'LOCAL_ONLY_UNAVAILABLE',
      }),
    ]);

    await invokeWithChannel(page, 'provision_llama_server', { variant: 'cpu' });
    const modelPath = 'C:/models/private-llama.gguf';
    await ipcBridge.registerVirtualFile(modelPath, [0x47, 0x47, 0x55, 0x46, 0x01]);
    await ipcBridge.invoke('import_local_model', { file_path: modelPath });
    await ipcBridge.invoke('start_llama_server');

    const succeeded = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      {
        session_id: session.id,
        prompt: 'Analyze my private architecture notes',
      },
    );
    expect(succeeded.ok).toBe(true);
    expect(succeeded.result?.provider).toBe('llama_server');
    expect(succeeded.result?.is_local).toBe(true);
  });

  test('[T2-F16-02] [Spec Miner #9] Zero manual model picker in Chat & Ctrl+J Slide-Over and bidirectional toggle sync', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.navigate('chat');
    await expect(page.getByTestId('workspace-chat')).toBeVisible();
    await expect(page.getByTestId('workspace-chat').locator('select')).toHaveCount(0);
    await expect(page.getByTestId('workspace-chat').locator('option')).toHaveCount(0);

    await lumina.toggleAiSlideOver();
    await expect(page.getByTestId('ai-slide-over')).toBeVisible();
    await expect(page.getByTestId('ai-slide-over').locator('select')).toHaveCount(0);
    await expect(page.getByTestId('ai-slide-over').locator('option')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('ai-slide-over')).toBeHidden();

    await page.getByTestId('toggle-enable-local-models').click();
    await page.getByTestId('toggle-enable-only-local-models').click();
    await expect
      .poll(async () => {
        const s = await ipcBridge.invoke<AppSettingsDto>('get_settings');
        return { local: s.enable_local_models, only: s.enable_only_local_models };
      })
      .toEqual({ local: true, only: true });

    await lumina.navigate('settings');
    await expect(page.getByTestId('workspace-settings')).toBeVisible();
    await expect(page.getByTestId('toggle-enable-local-models')).toBeChecked();
    await expect(page.getByTestId('toggle-enable-only-local-models')).toBeChecked();

    await page.getByTestId('toggle-enable-only-local-models').click();
    await expect
      .poll(async () => {
        const s = await ipcBridge.invoke<AppSettingsDto>('get_settings');
        return s.enable_only_local_models;
      })
      .toBe(false);

    await lumina.navigate('chat');
    await expect(page.getByTestId('toggle-enable-local-models')).toBeChecked();
    await expect(page.getByTestId('toggle-enable-only-local-models')).not.toBeChecked();
  });

  test('[T2-F16-03] [Spec Miner #10] SseMockServer splits multi-byte UTF-8 across chunks without replacement char, drops mid-stream, and rejects missing ?alt=sse', async ({
    sseMock,
  }) => {
    const badGemRes = await fetch(
      `${sseMock.getUrl()}/v1beta/models/gemini-2.5-flash:streamGenerateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [] }),
      },
    );
    expect(badGemRes.status).toBe(400);

    const payloadText = 'Café 🚀 rocket';
    const sampleEvent = `data: ${JSON.stringify({
      id: 'chatcmpl-mock',
      object: 'chat.completion.chunk',
      choices: [{ index: 0, delta: { content: payloadText }, finish_reason: null }],
    })}\n\n`;
    const sampleBuf = Buffer.from(sampleEvent, 'utf8');
    const rocketIdx = sampleBuf.indexOf(Buffer.from('🚀', 'utf8'));
    const eAcuteIdx = sampleBuf.indexOf(Buffer.from('é', 'utf8'));
    expect(rocketIdx).toBeGreaterThan(0);
    expect(eAcuteIdx).toBeGreaterThan(0);

    sseMock.enqueueResponse({
      textChunks: [payloadText],
      format: 'openai',
      splitUtf8AtBytes: [eAcuteIdx + 1, rocketIdx + 2],
    });

    const utf8Res = await fetch(`${sseMock.getUrl()}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stream: true }),
    });
    expect(utf8Res.status).toBe(200);
    const decoded = await utf8Res.text();
    expect(decoded).not.toContain('\uFFFD');
    expect(decoded).toContain(payloadText);

    sseMock.enqueueFault({ kind: 'drop_mid_stream', afterChunks: 2 });
    let streamErrorCaught = false;
    try {
      const dropRes = await fetch(`${sseMock.getUrl()}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stream: true }),
      });
      await dropRes.text();
    } catch {
      streamErrorCaught = true;
    }
    expect(streamErrorCaught).toBe(true);
  });

  test('[T2-F16-04] [Spec Miner #11] Circuit Breaker Half-Open probe & exponential backoff (15s->30s->60s->cap 900s->Closed)', async ({
    page,
    ipcBridge,
  }) => {
    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'gemini',
      api_key: 'mock-gemini-key',
    });
    const session = await ipcBridge.invoke<ChatSessionDto>('create_chat_session', {
      title: 'Breaker Backoff',
    });

    let currentEpochMs = Date.parse('2026-05-04T10:00:00Z');
    const advanceSecs = async (secs: number) => {
      currentEpochMs += secs * 1000;
      await ipcBridge.setClock(new Date(currentEpochMs).toISOString().replace(/\.\d{3}Z$/, 'Z'));
    };

    const expectedCooldowns = [15, 30, 60, 120, 240, 480, 900, 900];
    for (let i = 0; i < expectedCooldowns.length; i += 1) {
      const fault =
        i === 0
          ? { kind: 'http_error' as const, status: 429 }
          : i === 2
            ? { kind: 'timeout' as const, delayMs: 5000 }
            : { kind: 'http_error' as const, status: 500 };
      await ipcBridge.injectFault('gemini', fault);

      const failRes = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
        page,
        'send_chat_message',
        { session_id: session.id, prompt: `Probe attempt ${i + 1}` },
      );
      expect(failRes.ok).toBe(false);
      expect(failRes.error?.code).toBe('NO_HEALTHY_CLOUD_PROVIDER');
      expect(failRes.channelAutoCleaned).toBe(true);
      expect(failRes.remainingCallbacks).toBe(0);

      const snap = await ipcBridge.getCircuitBreakerState('gemini');
      expect(snap.state).toBe('Open');
      expect(snap.consecutive_failures).toBe(i + 1);
      expect(snap.cooldown_secs).toBe(expectedCooldowns[i]);

      if (i === 0) {
        await advanceSecs(10);
        const stillOpen = await ipcBridge.getCircuitBreakerState('gemini');
        expect(stillOpen.state).toBe('Open');
        await advanceSecs(5);
      } else {
        await advanceSecs(expectedCooldowns[i]);
      }

      const halfOpen = await ipcBridge.getCircuitBreakerState('gemini');
      expect(halfOpen.state).toBe('HalfOpen');
    }

    const recoveryRes = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      { session_id: session.id, prompt: 'Recovery probe' },
    );
    expect(recoveryRes.ok).toBe(true);
    expect(recoveryRes.result?.provider).toBe('gemini');

    const closedSnap = await ipcBridge.getCircuitBreakerState('gemini');
    expect(closedSnap.state).toBe('Closed');
    expect(closedSnap.consecutive_failures).toBe(0);
    expect(closedSnap.cooldown_secs).toBe(0);
  });

  test('[T2-F16-05] 401 AUTH_ERROR does not trip breaker; all-Open cloud fails over to local when enabled or throws NO_HEALTHY_CLOUD_PROVIDER', async ({
    page,
    ipcBridge,
  }) => {
    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'gemini',
      api_key: 'bad-gemini-key',
    });
    const session = await ipcBridge.invoke<ChatSessionDto>('create_chat_session', {
      title: 'Auth & Exhaustion',
    });

    await ipcBridge.injectFault('gemini', {
      kind: 'http_error',
      status: 401,
      message: 'Invalid API key',
    });
    const authRes = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      { session_id: session.id, prompt: 'Check auth handling' },
    );
    expect(authRes.ok).toBe(false);
    expect(authRes.error?.code).toBe('AUTH_ERROR');
    expect(authRes.channelAutoCleaned).toBe(true);
    expect(authRes.remainingCallbacks).toBe(0);

    const afterAuthSnap = await ipcBridge.getCircuitBreakerState('gemini');
    expect(afterAuthSnap.state).toBe('Closed');
    expect(afterAuthSnap.consecutive_failures).toBe(0);

    await ipcBridge.injectFault('gemini', { kind: 'http_error', status: 503 });
    const allOpenFail = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      { session_id: session.id, prompt: 'All cloud down' },
    );
    expect(allOpenFail.ok).toBe(false);
    expect(allOpenFail.error?.code).toBe('NO_HEALTHY_CLOUD_PROVIDER');

    await invokeWithChannel(page, 'provision_llama_server', { variant: 'cpu' });
    const modelPath = 'C:/models/fallback.gguf';
    await ipcBridge.registerVirtualFile(modelPath, [0x47, 0x47, 0x55, 0x46, 0x01]);
    await ipcBridge.invoke('import_local_model', { file_path: modelPath });
    await ipcBridge.invoke('start_llama_server');
    await ipcBridge.invoke('update_settings', {
      patch: { enable_local_models: true },
    });

    const localFallback = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      {
        session_id: session.id,
        prompt: 'Analyze tradeoffs while cloud circuit is open',
      },
    );
    expect(localFallback.ok).toBe(true);
    expect(localFallback.result?.provider).toBe('llama_server');
    expect(localFallback.result?.is_local).toBe(true);
  });

  test('[T2-F16-06] Hybrid Fast intent falls back to configured cloud provider when llama-server faults', async ({
    page,
    ipcBridge,
  }) => {
    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'gemini',
      api_key: 'mock-gemini-key',
    });
    await invokeWithChannel(page, 'provision_llama_server', { variant: 'cpu' });
    const modelPath = 'C:/models/fast.gguf';
    await ipcBridge.registerVirtualFile(modelPath, [0x47, 0x47, 0x55, 0x46, 0x01]);
    await ipcBridge.invoke('import_local_model', { file_path: modelPath });
    await ipcBridge.invoke('start_llama_server');
    await ipcBridge.invoke('update_settings', {
      patch: { enable_local_models: true, enable_only_local_models: false },
    });

    await ipcBridge.injectFault('llama_server', {
      kind: 'io_error',
      message: 'Local sidecar pipe broken',
    });

    const session = await ipcBridge.invoke<ChatSessionDto>('create_chat_session', {
      title: 'Local Fault Cloud Fallback',
    });
    const res = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      { session_id: session.id, prompt: 'Shorten this note' },
    );
    expect(res.ok).toBe(true);
    expect(res.result?.intent).toBe('Fast');
    expect(res.result?.provider).toBe('gemini');
    expect(res.result?.is_local).toBe(false);
  });

  // ---------------------------------------------------------------------------
  // F17 Boundaries: Chat Validation, Tool Errors, Inline AI & Channel Leaks
  // ---------------------------------------------------------------------------

  test('[T2-F17-01] Empty/whitespace prompt and missing session_id reject cleanly without mutating chat_messages', async ({
    page,
    ipcBridge,
  }) => {
    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'gemini',
      api_key: 'mock-gemini-key',
    });
    const session = await ipcBridge.invoke<ChatSessionDto>('create_chat_session', {
      title: 'Validation Session',
    });

    const emptyErr = await invokeExpectError(page, 'send_chat_message', {
      session_id: session.id,
      prompt: '   \n\t  ',
    });
    expect(emptyErr.code).toBe('VALIDATION_ERROR');

    const missingSessErr = await invokeExpectError(page, 'send_chat_message', {
      session_id: 'chat-missing-999',
      prompt: 'Hello?',
    });
    expect(missingSessErr.code).toBe('NOT_FOUND');

    const msgs = await ipcBridge.invoke<ChatMessageDto[]>('get_chat_messages', {
      session_id: session.id,
    });
    expect(msgs).toEqual([]);
  });

  test('[T2-F17-02] get_chat_messages and delete_chat_session on non-existent session_id return NOT_FOUND', async ({
    page,
  }) => {
    const getErr = await invokeExpectError(page, 'get_chat_messages', {
      session_id: 'chat-nonexistent-1',
    });
    expect(getErr.code).toBe('NOT_FOUND');

    const delErr = await invokeExpectError(page, 'delete_chat_session', {
      session_id: 'chat-nonexistent-1',
    });
    expect(delErr.code).toBe('NOT_FOUND');
  });

  test('[T2-F17-03] Unknown tool name and invalid tool arguments emit tool_result is_error:true and allow chat turn to finish', async ({
    page,
    ipcBridge,
  }) => {
    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'gemini',
      api_key: 'mock-gemini-key',
    });
    const session = await ipcBridge.invoke<ChatSessionDto>('create_chat_session', {
      title: 'Tool Error Handling',
    });

    await ipcBridge.queueToolCall('unknown_tool', { foo: 'bar' });
    await ipcBridge.queueToolCall('create_task', { title: '   ' });
    await ipcBridge.queueToolCall('append_to_note', {
      page_id: 'page-does-not-exist',
      markdown_body: 'extra text',
    });

    const res = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      { session_id: session.id, prompt: 'Run invalid tools safely' },
    );
    expect(res.ok).toBe(true);
    expect(res.channelAutoCleaned).toBe(true);
    expect(res.remainingCallbacks).toBe(0);

    const toolResults = res.events.filter(
      (e): e is Extract<AiStreamEvent, { type: 'tool_result' }> =>
        e.type === 'tool_result',
    );
    expect(toolResults).toHaveLength(3);
    expect(toolResults.every((r) => r.is_error === true)).toBe(true);
    expect(res.events[res.events.length - 1].type).toBe('done');
  });

  test('[T2-F17-04] run_inline_ai_action rejects invalid action, empty text, and unavailable local-only mode', async ({
    page,
    ipcBridge,
  }) => {
    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'gemini',
      api_key: 'mock-gemini-key',
    });

    const invalidActionErr = await invokeExpectError(page, 'run_inline_ai_action', {
      action: 'translate',
      text: 'Hello world',
    });
    expect(invalidActionErr.code).toBe('VALIDATION_ERROR');

    const emptyTextErr = await invokeExpectError(page, 'run_inline_ai_action', {
      action: 'summarize',
      text: '   ',
    });
    expect(emptyTextErr.code).toBe('VALIDATION_ERROR');

    await ipcBridge.invoke('update_settings', {
      patch: { enable_only_local_models: true },
    });
    const localUnavail = await invokeWithChannel<InlineAiResultDto, AiStreamEvent>(
      page,
      'run_inline_ai_action',
      {
        action: 'rewrite',
        text: 'Rewrite this offline',
      },
    );
    expect(localUnavail.ok).toBe(false);
    expect(localUnavail.error?.code).toBe('LOCAL_ONLY_UNAVAILABLE');
    expect(localUnavail.channelAutoCleaned).toBe(true);
    expect(localUnavail.remainingCallbacks).toBe(0);
    expect(localUnavail.events).toEqual([
      expect.objectContaining({
        type: 'error',
        code: 'LOCAL_ONLY_UNAVAILABLE',
      }),
    ]);
  });

  test('[T2-F17-05] create_note tool on empty database auto-provisions default Notebook and Section', async ({
    page,
    ipcBridge,
  }) => {
    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'gemini',
      api_key: 'mock-gemini-key',
    });
    const session = await ipcBridge.invoke<ChatSessionDto>('create_chat_session', {
      title: 'Auto Provision Note',
    });

    await ipcBridge.queueToolCall('create_note', {
      title: 'Zero-State Quick Note',
      markdown_body: 'Captured without existing notebooks.',
      tags: ['quick', 'captured'],
    });

    const res = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      { session_id: session.id, prompt: 'Save a quick note' },
    );
    expect(res.ok).toBe(true);

    const toolRes = res.events.find(
      (e): e is Extract<AiStreamEvent, { type: 'tool_result' }> =>
        e.type === 'tool_result' && e.tool_name === 'create_note',
    );
    expect(toolRes?.is_error).toBe(false);
    const created = toolRes?.result as { page_id: string; section_id: string };

    const notebooks = await ipcBridge.invoke<Array<{ id: string; title: string }>>(
      'list_notebooks',
    );
    expect(notebooks).toHaveLength(1);
    expect(notebooks[0].title).toBe('Inbox Notebook');

    const sections = await ipcBridge.invoke<Array<{ id: string; title: string }>>(
      'list_sections',
      { notebook_id: notebooks[0].id },
    );
    expect(sections).toHaveLength(1);
    expect(sections[0].id).toBe(created.section_id);
    expect(sections[0].title).toBe('Quick Notes');

    const pageDetail = await ipcBridge.invoke<PageDetailDto>('get_page', {
      id: created.page_id,
    });
    expect(pageDetail.title).toBe('Zero-State Quick Note');
    expect(pageDetail.tags).toEqual(['quick', 'captured']);
  });

  test('[T2-F17-06] Multi-turn Channel streaming across 3 consecutive turns leaks zero callbacks and preserves message order', async ({
    page,
    ipcBridge,
  }) => {
    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'gemini',
      api_key: 'mock-gemini-key',
    });
    const session = await ipcBridge.invoke<ChatSessionDto>('create_chat_session', {
      title: 'Multi-Turn Channel Stability',
    });

    for (let turn = 1; turn <= 3; turn += 1) {
      await ipcBridge.setNextAiResponse({
        chunks: [`Turn-${turn}-A `, `Turn-${turn}-B`],
      });
      const res = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
        page,
        'send_chat_message',
        { session_id: session.id, prompt: `Turn ${turn} prompt` },
      );
      expect(res.ok).toBe(true);
      expect(res.channelAutoCleaned).toBe(true);
      expect(res.remainingCallbacks).toBe(0);
      expect(res.result?.content).toBe(`Turn-${turn}-A Turn-${turn}-B`);
    }

    const history = await ipcBridge.invoke<ChatMessageDto[]>('get_chat_messages', {
      session_id: session.id,
    });
    expect(history).toHaveLength(6);
    expect(history.map((m) => m.role)).toEqual([
      'user',
      'assistant',
      'user',
      'assistant',
      'user',
      'assistant',
    ]);
    expect(history[1].content).toBe('Turn-1-A Turn-1-B');
    expect(history[3].content).toBe('Turn-2-A Turn-2-B');
    expect(history[5].content).toBe('Turn-3-A Turn-3-B');
  });
});
