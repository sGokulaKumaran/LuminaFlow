import { listen } from '@tauri-apps/api/event';
import { create } from 'zustand';
import {
  AI_MANIFEST,
  chunkNoteForBudget,
  CLOUD_MODELS_STORAGE_KEY,
  CLOUD_PROVIDER_CATALOG,
  extractChatStructuringNote,
  readCloudModelsMap,
  readSelectedAiTarget,
  structuredJsonToMarkdown,
  synthesizeMissingWorkspaceAction,
  TARGET_STORAGE_KEY,
  trimMessagesToBudget,
} from '../lib/aiManifest';
import {
  aiCancelActiveTask,
  aiChatStream,
  aiDeleteApiKey,
  aiDeleteProvider,
  aiGetLocalConfig,
  aiGetStatus,
  aiImportLocalModel,
  aiInstallLocalModel,
  aiListProviders,
  aiOpenModelsFolder,
  aiSaveProvider,
  aiSetApiKey,
  aiStartLocalServer,
  aiStopLocalServer,
  aiTestCloudProvider,
  aiTestLocalConnection,
  aiTestProvider,
  aiUpdateLocalConfig,
  callBrowserExternalProvider,
  DEFAULT_LOCAL_AI_CONFIG,
  getBrowserDevApiKey,
  isTauriRuntime,
} from '../lib/tauri';
import type {
  AiActionProposal,
  AiSystemStatusDto,
  AiTargetSelection,
  ExternalAiProviderDto,
  LocalAiConfigDto,
  LocalHealthResultDto,
  SaveExternalProviderInput,
  TaskPriority,
} from '../lib/types';
import { parseCanvasDoc } from '../features/notes/FreestyleCanvas';
import { markdownToTipTapDoc } from '../features/notes/markdownToTipTap';
import { useAppStore } from './useAppStore';
import { useNotesStore } from './useNotesStore';
import { useTodoStore } from './useTodoStore';

let activeBrowserAbort: AbortController | null = null;

function stripThinkTags(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  provider?: string;
  actions?: AiActionProposal[];
  createdAt: string;
}

function cleanActionField(raw: string | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/\]{1,2}$/, '')
    .replace(/^<+|>+$/g, '')
    .trim();
}

/**
 * Strips complete or in-progress [[ACTION:... blocks during live streaming so raw bracketed
 * tokens or repetition loops never flicker or overflow mid-stream.
 */
export function stripLiveActionMarkup(text: string): string {
  let out = text.replace(/\[\[ACTION:(?:CREATE_TODO|CREATE_NOTE)\|[^\n]*?(?:\]\]|$)/g, '');
  const partialIdx = out.indexOf('[[ACTION:');
  if (partialIdx >= 0) {
    out = out.slice(0, partialIdx);
  }
  return out.trim();
}

/**
 * Parses LuminaFlow [[ACTION:CREATE_TODO|...]] and [[ACTION:CREATE_NOTE|...]]
 * blocks from assistant output into one-click applyable proposals, salvaging valid fields
 * and stripping malformed brackets or trailing |key=val repetition loops.
 */
export function parseAiActionProposals(text: string): {
  cleanText: string;
  actions: AiActionProposal[];
} {
  const actions: AiActionProposal[] = [];
  const regex = /\[\[ACTION:(CREATE_TODO|CREATE_NOTE)\|([^\n]*?)(?:\]\]|$)/g;
  let idx = 0;

  const cleanText = text
    .replace(regex, (_full, kind: string, rawBody: string) => {
      // If the 0.8B model closed notes with a stray `]` before hallucinated `|category=...` / `|due=...`
      const coreBody = rawBody.split(/\]\|/)[0];
      const fields = new Map<string, string>();
      for (const part of coreBody.split('|')) {
        const eq = part.indexOf('=');
        if (eq > 0) {
          const k = part.slice(0, eq).trim().toLowerCase();
          if (!fields.has(k)) {
            fields.set(k, cleanActionField(part.slice(eq + 1)));
          }
        }
      }
      const title =
        fields.get('title') ||
        fields.get('task') ||
        fields.get('name') ||
        'Untitled';
      if (kind === 'CREATE_TODO') {
        const rawPrio = (fields.get('priority') || 'p2').toLowerCase();
        const priority: TaskPriority =
          rawPrio === 'p1' || rawPrio === '1'
            ? 1
            : rawPrio === 'p3' || rawPrio === '3'
              ? 3
              : rawPrio === 'p4' || rawPrio === '4'
                ? 4
                : 2;
        actions.push({
          id: `act-${Date.now()}-${idx++}`,
          kind: 'create_todo',
          title,
          priority,
          notes: fields.get('notes'),
        });
      } else {
        actions.push({
          id: `act-${Date.now()}-${idx++}`,
          kind: 'create_note',
          title,
          content: fields.get('content') || '',
        });
      }
      return '';
    })
    .replace(/(?:\|[a-z_]+=\S*){3,}/gi, '')
    .trim();

  return { cleanText, actions };
}

interface AiStoreState {
  messages: ChatMessage[];
  isStreaming: boolean;
  status: AiSystemStatusDto | null;
  localConfig: LocalAiConfigDto;
  externalProviders: ExternalAiProviderDto[];
  selectedTarget: AiTargetSelection;
  cloudModels: Record<string, string>;
  cloudHealth: Record<string, LocalHealthResultDto>;
  connectionHealth: LocalHealthResultDto | null;
  installProgress: { stage: string; pct: number; message: string } | null;
  error: string | null;

  setSelectedTarget: (target: AiTargetSelection) => void;
  setCloudModel: (provider: string, modelId: string) => void;
  loadExternalProviders: () => Promise<void>;
  saveExternalProvider: (input: SaveExternalProviderInput) => Promise<void>;
  deleteExternalProvider: (id: string) => Promise<void>;
  testExternalProvider: (id: string) => Promise<LocalHealthResultDto | null>;
  testCloudProvider: (provider: string) => Promise<LocalHealthResultDto | null>;
  refreshStatus: () => Promise<void>;
  loadLocalConfig: () => Promise<void>;
  saveLocalConfig: (patch: Partial<LocalAiConfigDto>) => Promise<void>;
  resetLocalConfig: () => Promise<void>;
  testLocalConnection: () => Promise<LocalHealthResultDto | null>;
  installDefaultLocalModel: () => Promise<void>;
  importLocalModel: (sourcePath: string) => Promise<void>;
  openModelsFolder: () => Promise<void>;
  startLocalServer: (modelName?: string) => Promise<void>;
  stopLocalServer: () => Promise<void>;
  saveApiKey: (provider: string, key: string) => Promise<void>;
  removeApiKey: (provider: string) => Promise<void>;
  sendMessage: (text: string, attachedContext?: string) => Promise<void>;
  stopStreaming: () => void;
  clearMessages: () => void;
  applyActionProposal: (messageId: string, actionId: string) => Promise<void>;
  insertTextIntoActiveNote: (text: string) => Promise<boolean>;
  replaceActiveNoteWithStructured: (markdown: string) => Promise<boolean>;
}

export const useAiStore = create<AiStoreState>((set, get) => ({
  messages: [],
  isStreaming: false,
  status: null,
  localConfig: { ...DEFAULT_LOCAL_AI_CONFIG },
  externalProviders: [],
  selectedTarget: readSelectedAiTarget(),
  cloudModels: readCloudModelsMap(),
  cloudHealth: {},
  connectionHealth: null,
  installProgress: null,
  error: null,

  setSelectedTarget: (target) => {
    set({ selectedTarget: target, error: null });
    try {
      localStorage.setItem(TARGET_STORAGE_KEY, JSON.stringify(target));
    } catch {
      // ignore
    }
  },

  setCloudModel: (provider, modelId) => {
    const next = { ...get().cloudModels, [provider]: modelId.trim() };
    set({ cloudModels: next });
    try {
      localStorage.setItem(CLOUD_MODELS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    const cur = get().selectedTarget;
    if (cur.provider === provider) {
      get().setSelectedTarget({ ...cur, modelId: modelId.trim() });
    }
  },

  loadExternalProviders: async () => {
    try {
      const list = await aiListProviders();
      set({ externalProviders: list });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  saveExternalProvider: async (input) => {
    try {
      const list = await aiSaveProvider(input);
      set({ externalProviders: list, error: null });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
      throw err;
    }
  },

  deleteExternalProvider: async (id) => {
    try {
      const list = await aiDeleteProvider(id);
      set({ externalProviders: list, error: null });
      if (get().selectedTarget.provider === id) {
        get().setSelectedTarget({
          provider: 'luminaflow',
          label: AI_MANIFEST.brandName,
        });
      }
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  testExternalProvider: async (id) => {
    try {
      const res = await aiTestProvider(id);
      set((s) => ({
        cloudHealth: { ...s.cloudHealth, [id]: res },
        error: null,
      }));
      return res;
    } catch (err) {
      const fail: LocalHealthResultDto = {
        healthy: false,
        latency_ms: 0,
        message: err instanceof Error ? err.message : String(err),
      };
      set((s) => ({ cloudHealth: { ...s.cloudHealth, [id]: fail } }));
      return fail;
    }
  },

  testCloudProvider: async (provider) => {
    try {
      const modelId = get().cloudModels[provider];
      const res = await aiTestCloudProvider(provider, modelId);
      set((s) => ({
        cloudHealth: { ...s.cloudHealth, [provider]: res },
        error: null,
      }));
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const fail: LocalHealthResultDto = {
        healthy: false,
        latency_ms: 0,
        message: msg,
      };
      set((s) => ({ cloudHealth: { ...s.cloudHealth, [provider]: fail } }));
      return fail;
    }
  },

  refreshStatus: async () => {
    try {
      const port = useAppStore.getState().settings.llama_server_port || 11435;
      const status = await aiGetStatus(port);
      set({ status, error: null });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  loadLocalConfig: async () => {
    try {
      const cfg = await aiGetLocalConfig();
      set({ localConfig: cfg });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  saveLocalConfig: async (patch) => {
    const merged: LocalAiConfigDto = { ...get().localConfig, ...patch };
    set({ localConfig: merged });
    try {
      const saved = await aiUpdateLocalConfig(merged);
      set({ localConfig: saved, error: null });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  resetLocalConfig: async () => {
    await get().saveLocalConfig({ ...DEFAULT_LOCAL_AI_CONFIG });
  },

  testLocalConnection: async () => {
    try {
      const port = useAppStore.getState().settings.llama_server_port || 11435;
      const res = await aiTestLocalConnection(port);
      set({ connectionHealth: res, error: null });
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const res: LocalHealthResultDto = {
        healthy: false,
        latency_ms: 0,
        message: msg,
      };
      set({ connectionHealth: res, error: msg });
      return res;
    }
  },

  installDefaultLocalModel: async () => {
    set({
      installProgress: {
        stage: 'binary',
        pct: 0,
        message: `Starting ${AI_MANIFEST.brandName} download...`,
      },
      error: null,
    });
    let unlisten: (() => void) | null = null;
    try {
      if (isTauriRuntime()) {
        unlisten = await listen<{
          stage: string;
          progress_pct: number;
          message: string;
        }>('ai://install-progress', (ev) => {
          set({
            installProgress: {
              stage: ev.payload.stage,
              pct: ev.payload.progress_pct,
              message: ev.payload.message,
            },
          });
        });
      }
      const port = useAppStore.getState().settings.llama_server_port || 11435;
      const local = await aiInstallLocalModel(port);
      set((s) => ({
        installProgress: null,
        status: s.status
          ? { ...s.status, local }
          : { local, cloud_providers: [] },
      }));
    } catch (err) {
      set({
        installProgress: null,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      unlisten?.();
    }
  },

  importLocalModel: async (sourcePath) => {
    try {
      const port = useAppStore.getState().settings.llama_server_port || 11435;
      const local = await aiImportLocalModel(sourcePath, port);
      set((s) => ({
        status: s.status
          ? { ...s.status, local }
          : { local, cloud_providers: [] },
        error: null,
      }));
      await get().loadLocalConfig();
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  openModelsFolder: async () => {
    try {
      await aiOpenModelsFolder();
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  startLocalServer: async (modelName) => {
    try {
      const port = useAppStore.getState().settings.llama_server_port || 11435;
      const local = await aiStartLocalServer(
        port,
        modelName ?? get().localConfig.active_model,
      );
      set((s) => ({
        status: s.status ? { ...s.status, local } : { local, cloud_providers: [] },
        error: null,
      }));
      await get().testLocalConnection();
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  stopLocalServer: async () => {
    try {
      const port = useAppStore.getState().settings.llama_server_port || 11435;
      const local = await aiStopLocalServer(port);
      set((s) => ({
        connectionHealth: null,
        status: s.status ? { ...s.status, local } : { local, cloud_providers: [] },
      }));
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  saveApiKey: async (provider, key) => {
    try {
      const cloud_providers = await aiSetApiKey(provider, key);
      set((s) => ({
        status: s.status
          ? { ...s.status, cloud_providers }
          : {
              local: {
                binary_installed: false,
                model_installed: false,
                server_running: false,
                port: 11435,
                active_model: null,
                models_dir: '',
                available_models: [],
              },
              cloud_providers,
            },
        error: null,
      }));
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  removeApiKey: async (provider) => {
    try {
      const cloud_providers = await aiDeleteApiKey(provider);
      set((s) => ({
        status: s.status ? { ...s.status, cloud_providers } : null,
        error: null,
      }));
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  sendMessage: async (text, attachedContext) => {
    const trimmed = text.trim();
    if (!trimmed || get().isStreaming) return;
    if (useAppStore.getState().aiStatus !== 'idle') {
      set({
        error:
          'AI is busy finishing another task. Wait for it to finish or stop it first.',
      });
      return;
    }

    const userContent = attachedContext
      ? `${trimmed}\n\n---\nContext:\n${attachedContext}`
      : trimmed;

    const userMsg: ChatMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    const assistantId = `msg-a-${Date.now() + 1}`;
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: new Date().toISOString(),
    };

    const historyPayload = [
      ...get().messages.map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: userContent },
    ];

    set((s) => ({
      messages: [...s.messages, userMsg, assistantMsg],
      isStreaming: true,
      error: null,
    }));
    useAppStore.getState().setAiStatus('streaming');

    const target = get().selectedTarget;
    const effectiveModelId =
      target.modelId ||
      (target.provider === 'luminaflow'
        ? AI_MANIFEST.modelFilename
        : get().cloudModels[target.provider]);

    if (!isTauriRuntime()) {
      if (import.meta.env.MODE === 'test') {
        const demoReply =
          `I am **LuminaFlow**, your private built-in assistant.\n\n` +
          `Here is a structured plan for: *${trimmed}*\n` +
          `- Clarify the core outcome\n` +
          `- Break it into concrete To-Dos\n` +
          `[[ACTION:CREATE_TODO|title=${trimmed.slice(0, 48)}|priority=p2|notes=Created by LuminaFlow]]`;
        const parsed = parseAiActionProposals(demoReply);
        set((s) => ({
          isStreaming: false,
          messages: s.messages.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: parsed.cleanText,
                  actions: parsed.actions,
                  provider: target.label || AI_MANIFEST.brandName,
                }
              : m,
          ),
        }));
        useAppStore.getState().setAiStatus('idle');
        return;
      }

      // Live browser dev mode: route to selected Cloud API or local llama-server
      const cfg = get().localConfig;
      const controller = new AbortController();
      activeBrowserAbort = controller;
      let accumulated = '';
      try {
        const extProvider = get().externalProviders.find(
          (p) => p.id === target.provider,
        );
        if (extProvider) {
          const res = await callBrowserExternalProvider(
            extProvider,
            historyPayload,
            cfg.system_prompt,
            AI_MANIFEST.runtime.chatTemperature,
            controller.signal,
          );
          const parsed = parseAiActionProposals(stripThinkTags(res.text));
          set((s) => ({
            isStreaming: false,
            messages: s.messages.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: parsed.cleanText,
                    actions: parsed.actions,
                    provider: res.label,
                  }
                : m,
            ),
          }));
          return;
        }

        const cloudMeta = CLOUD_PROVIDER_CATALOG.find(
          (p) => p.id === target.provider,
        );
        if (cloudMeta) {
          const apiKey = getBrowserDevApiKey(cloudMeta.id);
          if (!apiKey) {
            throw new Error(
              `No API key configured for ${cloudMeta.label}. Add it in Settings.`,
            );
          }
          const chosenModel = effectiveModelId || cloudMeta.defaultModel;

          if (cloudMeta.id === 'gemini') {
            const url = `${cloudMeta.endpoint}/${encodeURIComponent(chosenModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
            const resp = await fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: cfg.system_prompt }] },
                contents: historyPayload.map((m) => ({
                  role: m.role === 'assistant' ? 'model' : 'user',
                  parts: [{ text: m.content }],
                })),
              }),
            });
            if (!resp.ok) {
              throw new Error(`${cloudMeta.label} returned HTTP ${resp.status}`);
            }
            const data = (await resp.json()) as {
              candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
            };
            accumulated = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
          } else {
            const resp = await fetch(cloudMeta.endpoint, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${apiKey}`,
              },
              signal: controller.signal,
              body: JSON.stringify({
                model: chosenModel,
                temperature: AI_MANIFEST.runtime.chatTemperature,
                stream: false,
                messages: [
                  { role: 'system', content: cfg.system_prompt },
                  ...historyPayload,
                ],
              }),
            });
            if (!resp.ok) {
              throw new Error(`${cloudMeta.label} returned HTTP ${resp.status}`);
            }
            const data = (await resp.json()) as {
              choices?: Array<{ message?: { content?: string } }>;
            };
            accumulated = data.choices?.[0]?.message?.content ?? '';
          }

          const parsed = parseAiActionProposals(stripThinkTags(accumulated));
          set((s) => ({
            isStreaming: false,
            messages: s.messages.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: parsed.cleanText,
                    actions: parsed.actions,
                    provider: cloudMeta.label,
                  }
                : m,
            ),
          }));
          return;
        }

        // Local built-in LuminaFlow AI or custom local GGUF via /llama-api proxy
        const chatStructNote = extractChatStructuringNote(userContent);
        if (chatStructNote) {
          const chunks = chunkNoteForBudget(chatStructNote, 2800);
          const rendered: string[] = [];
          for (const chunk of chunks) {
            const resp = await fetch('/llama-api/v1/chat/completions', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({
                model: effectiveModelId || AI_MANIFEST.modelFilename,
                temperature: AI_MANIFEST.runtime.structureTemperature,
                max_tokens: AI_MANIFEST.runtime.structureMaxTokens ?? 640,
                repeat_penalty: 1.12,
                stream: false,
                chat_template_kwargs: { enable_thinking: false },
                messages: [
                  {
                    role: 'user',
                    content: `Structure the following input into JSON:\n${chunk}`,
                  },
                ],
              }),
            });
            if (!resp.ok) {
              throw new Error(
                `${AI_MANIFEST.brandName} returned HTTP ${resp.status}`,
              );
            }
            const data = (await resp.json()) as {
              choices?: Array<{ message?: { content?: string } }>;
            };
            rendered.push(
              structuredJsonToMarkdown(
                'structure',
                chunk,
                data.choices?.[0]?.message?.content ?? '',
              ),
            );
          }
          const finalMd = rendered.join('\n\n');
          set((s) => ({
            isStreaming: false,
            messages: s.messages.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: finalMd,
                    actions: [],
                    provider: target.label || AI_MANIFEST.brandName,
                  }
                : m,
            ),
          }));
          return;
        }

        const trimmedHistory = trimMessagesToBudget(
          cfg.system_prompt,
          historyPayload,
          cfg.context_size || AI_MANIFEST.runtime.contextSize,
          AI_MANIFEST.runtime.chatMaxTokens ?? 512,
        );
        const resp = await fetch('/llama-api/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            model: effectiveModelId || AI_MANIFEST.modelFilename,
            temperature: cfg.temperature ?? AI_MANIFEST.runtime.chatTemperature,
            max_tokens: AI_MANIFEST.runtime.chatMaxTokens ?? 512,
            repeat_penalty: 1.12,
            stream: true,
            chat_template_kwargs: { enable_thinking: false },
            messages: [
              { role: 'system', content: cfg.system_prompt },
              ...trimmedHistory,
            ],
          }),
        });
        if (!resp.ok || !resp.body) {
          throw new Error(
            `${AI_MANIFEST.brandName} returned HTTP ${resp.status}`,
          );
        }

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (payload === '[DONE]') continue;
            try {
              const json = JSON.parse(payload) as {
                choices?: Array<{ delta?: { content?: string } }>;
              };
              const delta = json.choices?.[0]?.delta?.content;
              if (delta) {
                accumulated += delta;
                const cleanLive = stripLiveActionMarkup(stripThinkTags(accumulated));
                set((s) => ({
                  messages: s.messages.map((m) =>
                    m.id === assistantId ? { ...m, content: cleanLive } : m,
                  ),
                }));
              }
            } catch {
              // ignore partial SSE JSON
            }
          }
        }

        const fallbackTag = synthesizeMissingWorkspaceAction(
          trimmed,
          accumulated,
        );
        const finalAccumulated = fallbackTag
          ? `${accumulated}\n${fallbackTag}`
          : accumulated;
        const parsed = parseAiActionProposals(stripThinkTags(finalAccumulated));
        set((s) => ({
          isStreaming: false,
          messages: s.messages.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: parsed.cleanText,
                  actions: parsed.actions,
                  provider: target.label || AI_MANIFEST.brandName,
                }
              : m,
          ),
        }));
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          set({
            error:
              err instanceof Error
                ? err.message
                : `Could not reach ${target.label || AI_MANIFEST.brandName}. Check Settings.`,
          });
        }
      } finally {
        activeBrowserAbort = null;
        set({ isStreaming: false });
        useAppStore.getState().setAiStatus('idle');
      }
      return;
    }

    const { settings } = useAppStore.getState();
    const isLocalSelection =
      target.provider === 'luminaflow' || target.provider === 'local_custom';

    let accumulated = '';
    try {
      await aiChatStream(
        historyPayload,
        true,
        isLocalSelection,
        settings.llama_server_port || AI_MANIFEST.runtime.port,
        (ev) => {
          if (ev.type === 'delta' && ev.delta) {
            accumulated += ev.delta;
            const cleanLive = stripLiveActionMarkup(stripThinkTags(accumulated));
            set((s) => ({
              messages: s.messages.map((m) =>
                m.id === assistantId ? { ...m, content: cleanLive } : m,
              ),
            }));
          } else if (ev.type === 'done') {
            const parsed = parseAiActionProposals(accumulated);
            set((s) => ({
              isStreaming: false,
              messages: s.messages.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      content: parsed.cleanText,
                      actions: parsed.actions,
                      provider: ev.provider || target.label,
                    }
                  : m,
              ),
            }));
          } else if (ev.type === 'error') {
            set({ isStreaming: false, error: ev.message || 'AI error' });
          }
        },
        target.provider,
        effectiveModelId,
      );
    } catch (err) {
      set({
        isStreaming: false,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      set({ isStreaming: false });
      useAppStore.getState().setAiStatus('idle');
    }
  },

  stopStreaming: () => {
    activeBrowserAbort?.abort();
    activeBrowserAbort = null;
    if (isTauriRuntime()) {
      void aiCancelActiveTask().catch(() => {});
    }
    set({ isStreaming: false });
    useAppStore.getState().setAiStatus('idle');
  },

  clearMessages: () => set({ messages: [], error: null }),

  applyActionProposal: async (messageId, actionId) => {
    const msg = get().messages.find((m) => m.id === messageId);
    const action = msg?.actions?.find((a) => a.id === actionId);
    if (!action || action.applied) return;

    if (action.kind === 'create_todo') {
      await useTodoStore.getState().addTask({
        title: action.title,
        priority: action.priority ?? 2,
        notes: action.notes,
        is_inbox: true,
      });
    } else if (action.kind === 'create_note') {
      const notesState = useNotesStore.getState();
      const sectionId = notesState.activeSectionId;
      if (sectionId) {
        const created = await notesState.createPage(
          sectionId,
          null,
          action.title,
        );
        if (created && action.content) {
          notesState.schedulePageSave(created.id, {
            content_json: JSON.stringify({
              type: 'onenote_canvas',
              containers: [
                {
                  id: 'c-default',
                  x: 24,
                  y: 24,
                  width: 580,
                  content: markdownToTipTapDoc(action.content),
                },
              ],
              shapes: [],
              strokes: [],
            }),
            plain_text: action.content,
          });
          await notesState.flushPendingSave();
        }
      }
    }

    set((s) => ({
      messages: s.messages.map((m) =>
        m.id === messageId
          ? {
              ...m,
              actions: m.actions?.map((a) =>
                a.id === actionId ? { ...a, applied: true } : a,
              ),
            }
          : m,
      ),
    }));
  },

  insertTextIntoActiveNote: async (text) => {
    const notesState = useNotesStore.getState();
    const page = notesState.activePage;
    if (!page || !text.trim()) return false;

    const canvas = parseCanvasDoc(page.content_json);
    const maxY = canvas.containers.reduce(
      (acc, c) => Math.max(acc, c.y + (c.height ?? 180)),
      24,
    );
    const newContainer = {
      id: `c-ai-${Date.now()}`,
      x: 24,
      y: canvas.containers.length === 0 ? 24 : maxY + 24,
      width: 580,
      content: markdownToTipTapDoc(text),
    };
    const nextDoc = {
      ...canvas,
      containers: [...canvas.containers, newContainer],
    };
    const combinedPlain = [page.plain_text, text].filter(Boolean).join('\n');
    notesState.schedulePageSave(page.id, {
      content_json: JSON.stringify(nextDoc),
      plain_text: combinedPlain,
    });
    await notesState.flushPendingSave();
    return true;
  },

  replaceActiveNoteWithStructured: async (markdown) => {
    const notesState = useNotesStore.getState();
    const page = notesState.activePage;
    if (!page || !markdown.trim()) return false;

    const canvas = parseCanvasDoc(page.content_json);
    const firstPos = canvas.containers[0];
    const nextDoc = {
      ...canvas,
      containers: [
        {
          id: firstPos?.id ?? 'c-default',
          x: firstPos?.x ?? 24,
          y: firstPos?.y ?? 24,
          width: Math.max(firstPos?.width ?? 620, 620),
          content: markdownToTipTapDoc(markdown),
        },
      ],
    };
    notesState.schedulePageSave(page.id, {
      content_json: JSON.stringify(nextDoc),
      plain_text: markdown,
    });
    await notesState.flushPendingSave();
    return true;
  },
}));
