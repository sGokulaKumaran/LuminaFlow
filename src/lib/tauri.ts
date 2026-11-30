import { Channel, invoke, isTauri } from '@tauri-apps/api/core';
import {
  AI_MANIFEST,
  CLOUD_PROVIDER_CATALOG,
  chunkNoteForBudget,
  guardStructuredOutput,
  isJsonStructuringAction,
  stripThinkTags as stripThinkTagsFromManifest,
  structuredJsonToMarkdown,
} from './aiManifest';
import {
  fallbackCreateNotebook,
  fallbackCreatePage,
  fallbackCreateSection,
  fallbackDeleteNotebook,
  fallbackDeletePage,
  fallbackDeleteSection,
  fallbackEmptyDeletedNotes,
  fallbackExportNotes,
  fallbackGetPage,
  fallbackListAllTags,
  fallbackListDeletedNotes,
  fallbackListNotebooks,
  fallbackListPages,
  fallbackListSections,
  fallbackPermanentDeleteNotebook,
  fallbackPermanentDeletePage,
  fallbackPermanentDeleteSection,
  fallbackReorderNotebooks,
  fallbackReorderPages,
  fallbackReorderSections,
  fallbackCopyPageToSection,
  fallbackMovePageToSection,
  fallbackRestoreNotebook,
  fallbackRestorePage,
  fallbackRestoreSection,
  fallbackSearchNotes,
  fallbackSetPageTags,
  fallbackUpdateNotebook,
  fallbackUpdatePage,
  fallbackUpdateSection,
  resetFallbackNotes,
} from './notesFallback';
import type {
  AiStreamEvent,
  AiSystemStatusDto,
  AppSettingsDto,
  LocalAiConfigDto,
  LocalAiStatusDto,
  LocalHealthResultDto,
  ProviderKeyStatusDto,
  CreateNotebookInput,
  CreatePageInput,
  CreateSectionInput,
  CreateTaskInput,
  DeletedNotesDto,
  ExportNotesInput,
  ExportResultDto,
  ExternalAiProviderDto,
  InlineAiAction,
  InlineAiResponse,
  NotebookDto,
  NoteSearchResultDto,
  PageDetailDto,
  PageOrderUpdate,
  PageSummaryDto,
  PartialAppSettings,
  ProjectSummaryDto,
  SaveExternalProviderInput,
  SearchNotesInput,
  SectionDto,
  StrategicGoalDto,
  SubtaskDto,
  TagDto,
  TaskDto,
  TaskView,
  UpdateNotebookInput,
  UpdatePageInput,
  UpdateSectionInput,
  UpdateTaskInput,
} from './types';
import {
  fallbackAddSubtask,
  fallbackCreateTask,
  fallbackDeleteSubtask,
  fallbackDeleteTask,
  fallbackEmptyTaskTrash,
  fallbackListProjects,
  fallbackListStrategicGoals,
  fallbackListTasks,
  fallbackPermanentDeleteTask,
  fallbackRestoreTask,
  fallbackSetTaskTags,
  fallbackToggleSubtask,
  fallbackUpdateTask,
} from './todosFallback';

const SETTINGS_STORAGE_KEY = 'luminaflow-settings';

export const DEFAULT_APP_SETTINGS: AppSettingsDto = {
  theme: 'system',
  enable_local_models: false,
  enable_only_local_models: false,
  due_soon_minutes: 15,
  quiet_hours_enabled: true,
  quiet_hours_start: '22:00',
  quiet_hours_end: '08:00',
  llama_server_port: 11435,
};

let memoryFallbackSettings: AppSettingsDto = { ...DEFAULT_APP_SETTINGS };

export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    (isTauri() || '__TAURI_INTERNALS__' in window)
  );
}

function readFallbackSettings(): AppSettingsDto {
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PartialAppSettings;
        memoryFallbackSettings = { ...DEFAULT_APP_SETTINGS, ...parsed };
        return { ...memoryFallbackSettings };
      }
    } catch {
      // Ignore malformed localStorage in browser fallback
    }
  }
  return { ...memoryFallbackSettings };
}

function writeFallbackSettings(next: AppSettingsDto): void {
  memoryFallbackSettings = { ...next };
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota issues in browser fallback
    }
  }
}

export function resetFallbackSettings(): void {
  memoryFallbackSettings = { ...DEFAULT_APP_SETTINGS };
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.removeItem(SETTINGS_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
}

export { resetFallbackNotes };

export async function getSettings(): Promise<AppSettingsDto> {
  if (isTauriRuntime()) {
    return invoke<AppSettingsDto>('get_settings');
  }
  return readFallbackSettings();
}

export async function updateSettings(
  patch: PartialAppSettings,
): Promise<AppSettingsDto> {
  if (isTauriRuntime()) {
    return invoke<AppSettingsDto>('update_settings', { patch });
  }
  const current = readFallbackSettings();
  const next: AppSettingsDto = {
    ...current,
    ...Object.fromEntries(
      Object.entries(patch).filter(([, value]) => value !== undefined),
    ),
  };
  writeFallbackSettings(next);
  return next;
}

// ============================================================================
// Notes IPC Wrappers (snake_case params matching #[tauri::command(rename_all = "snake_case")])
// ============================================================================

export async function listNotebooks(): Promise<NotebookDto[]> {
  if (isTauriRuntime()) {
    return invoke<NotebookDto[]>('list_notebooks');
  }
  return fallbackListNotebooks();
}

export async function createNotebook(
  input: CreateNotebookInput,
): Promise<NotebookDto> {
  if (isTauriRuntime()) {
    return invoke<NotebookDto>('create_notebook', {
      title: input.title,
      color: input.color,
      icon: input.icon,
    });
  }
  return fallbackCreateNotebook(input);
}

export async function updateNotebook(
  input: UpdateNotebookInput,
): Promise<NotebookDto> {
  if (isTauriRuntime()) {
    return invoke<NotebookDto>('update_notebook', {
      id: input.id,
      title: input.title,
      color: input.color,
      icon: input.icon,
      sort_order: input.sort_order,
    });
  }
  return fallbackUpdateNotebook(input);
}

export async function deleteNotebook(id: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke<void>('delete_notebook', { id });
  }
  fallbackDeleteNotebook(id);
}

export async function listSections(notebook_id: string): Promise<SectionDto[]> {
  if (isTauriRuntime()) {
    return invoke<SectionDto[]>('list_sections', { notebook_id });
  }
  return fallbackListSections(notebook_id);
}

export async function createSection(
  input: CreateSectionInput,
): Promise<SectionDto> {
  if (isTauriRuntime()) {
    return invoke<SectionDto>('create_section', {
      notebook_id: input.notebook_id,
      title: input.title,
      color: input.color,
    });
  }
  return fallbackCreateSection(input);
}

export async function updateSection(
  input: UpdateSectionInput,
): Promise<SectionDto> {
  if (isTauriRuntime()) {
    return invoke<SectionDto>('update_section', {
      id: input.id,
      title: input.title,
      color: input.color,
      sort_order: input.sort_order,
    });
  }
  return fallbackUpdateSection(input);
}

export async function deleteSection(id: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke<void>('delete_section', { id });
  }
  fallbackDeleteSection(id);
}

export async function listPages(section_id: string): Promise<PageSummaryDto[]> {
  if (isTauriRuntime()) {
    return invoke<PageSummaryDto[]>('list_pages', { section_id });
  }
  return fallbackListPages(section_id);
}

export async function getPage(id: string): Promise<PageDetailDto> {
  if (isTauriRuntime()) {
    return invoke<PageDetailDto>('get_page', { id });
  }
  return fallbackGetPage(id);
}

export async function createPage(input: CreatePageInput): Promise<PageDetailDto> {
  if (isTauriRuntime()) {
    return invoke<PageDetailDto>('create_page', {
      section_id: input.section_id,
      parent_page_id: input.parent_page_id ?? undefined,
      title: input.title,
      content_json: input.content_json,
      plain_text: input.plain_text,
    });
  }
  return fallbackCreatePage(input);
}

export async function updatePage(input: UpdatePageInput): Promise<PageDetailDto> {
  if (isTauriRuntime()) {
    const clearParent =
      input.clear_parent || input.parent_page_id === null || input.parent_page_id === '';
    return invoke<PageDetailDto>('update_page', {
      id: input.id,
      title: input.title,
      content_json: input.content_json,
      plain_text: input.plain_text,
      parent_page_id: clearParent ? undefined : input.parent_page_id,
      is_pinned: input.is_pinned,
      sort_order: input.sort_order,
      clear_parent: clearParent ? true : undefined,
    });
  }
  return fallbackUpdatePage(input);
}

export async function deletePage(id: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke<void>('delete_page', { id });
  }
  fallbackDeletePage(id);
}

export async function listDeletedNotes(): Promise<DeletedNotesDto> {
  if (isTauriRuntime()) {
    return invoke<DeletedNotesDto>('list_deleted_notes');
  }
  return fallbackListDeletedNotes();
}

export async function restoreNotebook(id: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke<void>('restore_notebook', { id });
  }
  fallbackRestoreNotebook(id);
}

export async function restoreSection(id: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke<void>('restore_section', { id });
  }
  fallbackRestoreSection(id);
}

export async function restorePage(id: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke<void>('restore_page', { id });
  }
  fallbackRestorePage(id);
}

export async function permanentDeleteNotebook(id: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke<void>('permanent_delete_notebook', { id });
  }
  fallbackPermanentDeleteNotebook(id);
}

export async function permanentDeleteSection(id: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke<void>('permanent_delete_section', { id });
  }
  fallbackPermanentDeleteSection(id);
}

export async function permanentDeletePage(id: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke<void>('permanent_delete_page', { id });
  }
  fallbackPermanentDeletePage(id);
}

export async function emptyDeletedNotes(): Promise<void> {
  if (isTauriRuntime()) {
    return invoke<void>('empty_deleted_notes');
  }
  fallbackEmptyDeletedNotes();
}

export async function reorderNotebooks(ordered_ids: string[]): Promise<void> {
  if (isTauriRuntime()) {
    return invoke<void>('reorder_notebooks', { ordered_ids });
  }
  fallbackReorderNotebooks(ordered_ids);
}

export async function reorderSections(
  notebook_id: string,
  ordered_ids: string[],
): Promise<void> {
  if (isTauriRuntime()) {
    return invoke<void>('reorder_sections', { notebook_id, ordered_ids });
  }
  fallbackReorderSections(notebook_id, ordered_ids);
}

export async function reorderPages(
  section_id: string,
  updates: PageOrderUpdate[],
): Promise<void> {
  if (isTauriRuntime()) {
    return invoke<void>('reorder_pages', { section_id, updates });
  }
  fallbackReorderPages(section_id, updates);
}

export async function copyPageToSection(
  page_id: string,
  target_section_id: string,
): Promise<PageDetailDto> {
  if (isTauriRuntime()) {
    return invoke<PageDetailDto>('copy_page_to_section', {
      page_id,
      target_section_id,
    });
  }
  return fallbackCopyPageToSection(page_id, target_section_id);
}

export async function movePageToSection(
  page_id: string,
  target_section_id: string,
): Promise<PageDetailDto> {
  if (isTauriRuntime()) {
    return invoke<PageDetailDto>('move_page_to_section', {
      page_id,
      target_section_id,
    });
  }
  return fallbackMovePageToSection(page_id, target_section_id);
}

export async function setPageTags(
  page_id: string,
  tags: string[],
): Promise<string[]> {
  if (isTauriRuntime()) {
    return invoke<string[]>('set_page_tags', { page_id, tags });
  }
  return fallbackSetPageTags(page_id, tags);
}

export async function listAllTags(): Promise<TagDto[]> {
  if (isTauriRuntime()) {
    return invoke<TagDto[]>('list_all_tags');
  }
  return fallbackListAllTags();
}

export async function searchNotes(
  input: SearchNotesInput,
): Promise<NoteSearchResultDto[]> {
  if (isTauriRuntime()) {
    return invoke<NoteSearchResultDto[]>('search_notes', {
      query: input.query,
      notebook_id: input.notebook_id,
      tag: input.tag,
      limit: input.limit,
    });
  }
  return fallbackSearchNotes(input);
}

export async function exportNotes(
  input: ExportNotesInput,
): Promise<ExportResultDto> {
  if (isTauriRuntime()) {
    return invoke<ExportResultDto>('export_notes', {
      scope: input.scope,
      id: input.id,
      format: input.format,
      dest_path: input.dest_path,
    });
  }
  return fallbackExportNotes(input);
}

const DEV_KEYS_STORAGE = 'luminaflow_dev_api_keys';
const DEV_PROVIDERS_STORAGE = 'luminaflow_dev_external_providers';

function readDevProviders(): ExternalAiProviderDto[] {
  try {
    const raw = localStorage.getItem(DEV_PROVIDERS_STORAGE);
    if (!raw) return [];
    const keys = readDevApiKeys();
    return (JSON.parse(raw) as ExternalAiProviderDto[]).map((p) => ({
      ...p,
      has_api_key: Boolean(keys[`provider_${p.id}`]?.trim()),
    }));
  } catch {
    return [];
  }
}

function writeDevProviders(list: ExternalAiProviderDto[]): void {
  try {
    localStorage.setItem(DEV_PROVIDERS_STORAGE, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export async function aiListProviders(): Promise<ExternalAiProviderDto[]> {
  if (!isTauriRuntime()) {
    return readDevProviders();
  }
  return invoke<ExternalAiProviderDto[]>('ai_list_providers');
}

export async function aiSaveProvider(
  input: SaveExternalProviderInput,
): Promise<ExternalAiProviderDto[]> {
  if (!isTauriRuntime()) {
    const id = input.id?.trim() || `ext-${Date.now()}`;
    const list = readDevProviders();
    const keys = readDevApiKeys();
    if (input.api_key && input.api_key.trim()) {
      keys[`provider_${id}`] = input.api_key.trim();
      writeDevApiKeys(keys);
    }
    const entry: ExternalAiProviderDto = {
      id,
      name: input.name.trim(),
      kind: input.kind,
      base_url: input.base_url.trim().replace(/\/+$/, ''),
      model_id: input.model_id.trim(),
      has_api_key: Boolean(keys[`provider_${id}`]?.trim()),
    };
    const idx = list.findIndex((p) => p.id === id);
    if (idx >= 0) list[idx] = entry;
    else list.push(entry);
    writeDevProviders(list);
    return list;
  }
  return invoke<ExternalAiProviderDto[]>('ai_save_provider', { input });
}

export async function aiDeleteProvider(
  id: string,
): Promise<ExternalAiProviderDto[]> {
  if (!isTauriRuntime()) {
    const list = readDevProviders().filter((p) => p.id !== id);
    writeDevProviders(list);
    const keys = readDevApiKeys();
    delete keys[`provider_${id}`];
    writeDevApiKeys(keys);
    return list;
  }
  return invoke<ExternalAiProviderDto[]>('ai_delete_provider', { id });
}

export async function callBrowserExternalProvider(
  provider: ExternalAiProviderDto,
  messages: Array<{ role: string; content: string }>,
  system: string,
  temperature: number,
  signal?: AbortSignal,
): Promise<{ text: string; label: string }> {
  const apiKey = getBrowserDevApiKey(`provider_${provider.id}`);
  const root = provider.base_url.trim().replace(/\/+$/, '');

  if (provider.kind === 'gemini') {
    if (!apiKey) throw new Error(`API key required for ${provider.name}.`);
    const url = `${root}/models/${encodeURIComponent(provider.model_id)}:generateContent`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: messages.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
        generationConfig: { temperature },
      }),
    });
    if (!resp.ok) throw new Error(`${provider.name} HTTP ${resp.status}`);
    const data = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return {
      text: data.candidates?.[0]?.content?.parts?.[0]?.text ?? '',
      label: provider.name,
    };
  }

  if (provider.kind === 'anthropic') {
    if (!apiKey) throw new Error(`API key required for ${provider.name}.`);
    const url = root.endsWith('/messages') ? root : `${root}/messages`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      signal,
      body: JSON.stringify({
        model: provider.model_id,
        max_tokens: 2048,
        temperature,
        system,
        messages: messages.map((m) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: m.content,
        })),
      }),
    });
    if (!resp.ok) throw new Error(`${provider.name} HTTP ${resp.status}`);
    const data = (await resp.json()) as {
      content?: Array<{ text?: string }>;
    };
    return { text: data.content?.[0]?.text ?? '', label: provider.name };
  }

  const url = root.endsWith('/chat/completions')
    ? root
    : `${root}/chat/completions`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      model: provider.model_id,
      temperature,
      stream: false,
      messages: [{ role: 'system', content: system }, ...messages],
    }),
  });
  if (!resp.ok) throw new Error(`${provider.name} HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return {
    text: data.choices?.[0]?.message?.content ?? '',
    label: provider.name,
  };
}

export async function aiTestProvider(
  id: string,
): Promise<LocalHealthResultDto> {
  if (!isTauriRuntime()) {
    const started = performance.now();
    const provider = readDevProviders().find((p) => p.id === id);
    if (!provider) {
      return { healthy: false, latency_ms: 0, message: 'Provider not found.' };
    }
    try {
      const res = await callBrowserExternalProvider(
        provider,
        [{ role: 'user', content: 'Ping' }],
        'Reply with OK.',
        0,
      );
      return {
        healthy: true,
        latency_ms: Math.round(performance.now() - started),
        message: `Connected to ${res.label} (${provider.model_id})`,
      };
    } catch (err) {
      return {
        healthy: false,
        latency_ms: Math.round(performance.now() - started),
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }
  return invoke<LocalHealthResultDto>('ai_test_provider', { id });
}

function readDevApiKeys(): Record<string, string> {
  try {
    const raw = sessionStorage.getItem(DEV_KEYS_STORAGE);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, string>;
  } catch {
    return {};
  }
}

function writeDevApiKeys(keys: Record<string, string>): void {
  try {
    sessionStorage.setItem(DEV_KEYS_STORAGE, JSON.stringify(keys));
  } catch {
    // ignore storage errors in restricted contexts
  }
}

export function getBrowserDevApiKey(provider: string): string | null {
  const k = readDevApiKeys()[provider]?.trim();
  return k ? k : null;
}

function buildBrowserInlinePrompt(action: InlineAiAction, text: string): {
  system: string;
  user: string;
} {
  if (action === 'structure' || action === 'rewrite') {
    return {
      system: `You are LuminaFlow, a strict and faithful note organizer.
Reorganize ONLY the user's text into clean Markdown.
Strict rules:
- Use ## section headings (e.g. ## Key Notes, ## Reminders & Checks, ## Quick Fragments).
- Use - bullets for notes and - [ ] checkboxes for questions, reminders, or tasks.
- Keep EVERY original word, number, time, and fragment from the user's note.
- NEVER invent, guess, or add any person, number, task, or topic that is not in the user's text.
- If a fragment is short or unclear, keep it verbatim under ## Quick Fragments.
- Output ONLY the structured Markdown (no intro, no commentary).`,
      user: `Reorganize ONLY the following note without adding any new facts:\n\n${text}`,
    };
  }
  if (action === 'structure_meeting') {
    return {
      system:
        'You are LuminaFlow, a strict meeting note organizer. Reorganize ONLY the user text into clean Markdown with ## Summary, ## Key Decisions & Discussion, and ## Action Items (- [ ] Task). Omit empty sections. NEVER invent facts not present in the user text. Output ONLY the structured Markdown.',
      user: `Organize ONLY these meeting notes without adding any new facts:\n\n${text}`,
    };
  }
  if (action === 'structure_study') {
    return {
      system:
        'You are LuminaFlow, a strict study note organizer. Reorganize ONLY the user text into clean Markdown with ## Core Concepts, ## Key Takeaways, and ## Review Checklist (- [ ] topic). Omit empty sections. NEVER invent facts not present in the user text. Output ONLY the structured Markdown.',
      user: `Organize ONLY these study notes without adding any new facts:\n\n${text}`,
    };
  }
  if (action === 'structure_checklist' || action === 'extract_todos') {
    return {
      system:
        'You are LuminaFlow, a strict task extractor. Turn ONLY the items in the user text into a clean Markdown checklist under ## High Priority and ## Tasks using `- [ ] ` items. NEVER invent tasks not mentioned in the user text. Output ONLY the Markdown checklist.',
      user: `Turn ONLY these notes into a checklist without adding new items:\n\n${text}`,
    };
  }
  return {
    system:
      'You are LuminaFlow, a concise private assistant. Summarize ONLY the text below into clear, short bullet points without inventing new facts.',
    user: `Summarize ONLY this cleanly:\n\n${text}`,
  };
}

async function callBrowserCloudOnce(
  provider: string,
  modelId: string | undefined,
  system: string,
  user: string,
  temperature: number,
): Promise<{ text: string; label: string }> {
  const meta = CLOUD_PROVIDER_CATALOG.find((p) => p.id === provider);
  if (!meta) throw new Error(`Unknown provider: ${provider}`);
  const apiKey = getBrowserDevApiKey(provider);
  if (!apiKey) {
    throw new Error(`No API key configured for ${meta.label}. Add it in Settings.`);
  }
  const chosenModel = modelId?.trim() || meta.defaultModel;

  if (provider === 'gemini') {
    const url = `${meta.endpoint}/${encodeURIComponent(chosenModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { temperature },
      }),
    });
    if (!resp.ok) {
      throw new Error(`${meta.label} HTTP ${resp.status}`);
    }
    const data = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const out = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    return { text: out, label: meta.label };
  }

  const resp = await fetch(meta.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: chosenModel,
      temperature,
      stream: false,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });
  if (!resp.ok) {
    throw new Error(`${meta.label} HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return { text: data.choices?.[0]?.message?.content ?? '', label: meta.label };
}

export async function runInlineAiAction(params: {
  action: InlineAiAction;
  text: string;
  page_id?: string;
  enableLocal?: boolean;
  enableOnlyLocal?: boolean;
  localPort?: number;
  selectedProvider?: string;
  selectedModel?: string;
  onEvent?: (event: AiStreamEvent) => void;
}): Promise<InlineAiResponse> {
  const isStructureAction =
    params.action === 'structure' ||
    params.action === 'rewrite' ||
    params.action === 'structure_meeting' ||
    params.action === 'structure_study' ||
    params.action === 'structure_checklist' ||
    params.action === 'extract_todos';
  const temp = isStructureAction
    ? AI_MANIFEST.runtime.structureTemperature
    : AI_MANIFEST.runtime.chatTemperature;

  if (!isTauriRuntime()) {
    if (import.meta.env.MODE === 'test') {
      return {
        status: 'deferred_m6',
        message: 'AI Auto-Router wires in M6',
      };
    }
    const prompt = buildBrowserInlinePrompt(params.action, params.text);
    const provider = params.selectedProvider || 'luminaflow';

    // User-added external provider in browser dev mode
    const extProvider = readDevProviders().find((p) => p.id === provider);
    if (extProvider) {
      const res = await callBrowserExternalProvider(
        extProvider,
        [{ role: 'user', content: prompt.user }],
        prompt.system,
        temp,
      );
      const finalText =
        isStructureAction && params.action !== 'extract_todos'
          ? guardStructuredOutput(params.text, res.text)
          : stripThinkTagsFromManifest(res.text);
      return {
        status: 'completed',
        result: {
          action: params.action,
          text: finalText,
          provider: res.label,
          is_local: false,
        },
      };
    }

    // Legacy cloud provider selected in browser dev mode
    if (CLOUD_PROVIDER_CATALOG.some((p) => p.id === provider)) {
      const res = await callBrowserCloudOnce(
        provider,
        params.selectedModel,
        prompt.system,
        prompt.user,
        temp,
      );
      const finalText =
        isStructureAction && params.action !== 'extract_todos'
          ? guardStructuredOutput(params.text, res.text)
          : stripThinkTagsFromManifest(res.text);
      return {
        status: 'completed',
        result: {
          action: params.action,
          text: finalText,
          provider: res.label,
          is_local: false,
        },
      };
    }

    try {
      const jsonMode = isJsonStructuringAction(params.action);
      const chunks = jsonMode ? chunkNoteForBudget(params.text, 2800) : [params.text];
      const outputs: string[] = [];
      for (const chunk of chunks) {
        const messagesPayload = jsonMode
          ? [{ role: 'user', content: `Structure the following input into JSON:\n${chunk}` }]
          : [
              { role: 'system', content: prompt.system },
              { role: 'user', content: prompt.user },
            ];
        const resp = await fetch('/llama-api/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: params.selectedModel || AI_MANIFEST.modelFilename,
            temperature: temp,
            max_tokens: AI_MANIFEST.runtime.structureMaxTokens ?? 640,
            stream: false,
            chat_template_kwargs: { enable_thinking: false },
            messages: messagesPayload,
          }),
        });
        if (!resp.ok) {
          throw new Error(`${AI_MANIFEST.brandName} HTTP ${resp.status}`);
        }
        const data = (await resp.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const raw = data.choices?.[0]?.message?.content ?? '';
        outputs.push(
          jsonMode
            ? structuredJsonToMarkdown(params.action, chunk, raw)
            : isStructureAction
              ? guardStructuredOutput(chunk, raw)
              : stripThinkTagsFromManifest(raw),
        );
      }
      const finalText = outputs.join('\n\n');
      return {
        status: 'completed',
        result: {
          action: params.action,
          text: finalText,
          provider: AI_MANIFEST.brandName,
          is_local: true,
        },
      };
    } catch {
      return {
        status: 'deferred_m6',
        message: `${AI_MANIFEST.brandName} is not running yet. Download or start it in Settings.`,
      };
    }
  }

  try {
    const result = await invoke<{ text: string; provider: string }>(
      'ai_inline_action',
      {
        action: params.action,
        text: params.text,
        enableLocal: params.enableLocal ?? true,
        enableOnlyLocal: params.enableOnlyLocal ?? false,
        localPort: params.localPort ?? AI_MANIFEST.runtime.port,
        selectedProvider: params.selectedProvider ?? 'luminaflow',
        selectedModel: params.selectedModel ?? null,
      },
    );
    return {
      status: 'completed',
      result: {
        action: params.action,
        text: result.text,
        provider: result.provider,
        is_local:
          params.selectedProvider === 'luminaflow' ||
          params.selectedProvider === 'local_custom' ||
          result.provider === AI_MANIFEST.brandName ||
          result.provider.startsWith('local'),
      },
    };
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : typeof err === 'object' && err !== null && 'message' in err
          ? String((err as { message: unknown }).message)
          : String(err);
    if (/not found|unknown command|Command .* not found/i.test(msg)) {
      return {
        status: 'deferred_m6',
        message: `Download ${AI_MANIFEST.brandName} in Settings to use Inline AI.`,
      };
    }
    throw err;
  }
}

export const DEFAULT_LOCAL_AI_CONFIG: LocalAiConfigDto = {
  active_model: AI_MANIFEST.modelFilename,
  system_prompt:
    'You are LuminaFlow, the friendly built-in private AI assistant inside the LuminaFlow desktop workspace (Notes, To-Dos, and Planning). Your name is LuminaFlow. Be natural, warm, and concise in casual chat. When asked to structure messy notes or make a plan, use clean Markdown (## Headings, bullet points, and - [ ] checklists). Never invent facts or tasks the user did not mention. Only emit [[ACTION:CREATE_TODO|title=...|priority=p2|notes=...]] or [[ACTION:CREATE_NOTE|title=...|content=...]] when the user explicitly asks to create or save a To-Do or Note.',
  temperature: AI_MANIFEST.runtime.chatTemperature,
  context_size: AI_MANIFEST.runtime.contextSize,
  auto_start: AI_MANIFEST.runtime.autoStart,
};

let fallbackLocalConfig: LocalAiConfigDto = { ...DEFAULT_LOCAL_AI_CONFIG };

export async function aiGetLocalConfig(): Promise<LocalAiConfigDto> {
  if (!isTauriRuntime()) {
    return { ...fallbackLocalConfig };
  }
  return invoke<LocalAiConfigDto>('ai_get_local_config');
}

export async function aiUpdateLocalConfig(
  config: LocalAiConfigDto,
): Promise<LocalAiConfigDto> {
  if (!isTauriRuntime()) {
    fallbackLocalConfig = { ...config };
    return { ...fallbackLocalConfig };
  }
  return invoke<LocalAiConfigDto>('ai_update_local_config', { config });
}

export async function aiTestLocalConnection(
  localPort = 11435,
): Promise<LocalHealthResultDto> {
  if (!isTauriRuntime()) {
    if (import.meta.env.MODE === 'test') {
      return {
        healthy: true,
        latency_ms: 12,
        message: `Connected (preview) on 127.0.0.1:${localPort}`,
      };
    }
    const started = performance.now();
    try {
      const resp = await fetch('/llama-api/health');
      const latency = Math.round(performance.now() - started);
      if (resp.ok) {
        return {
          healthy: true,
          latency_ms: latency,
          message: `Connected to ${AI_MANIFEST.brandName} (Offline)`,
        };
      }
      return {
        healthy: false,
        latency_ms: latency,
        message: `Server returned HTTP ${resp.status}`,
      };
    } catch {
      return {
        healthy: false,
        latency_ms: 0,
        message: `Not reachable on 127.0.0.1:${localPort}`,
      };
    }
  }
  return invoke<LocalHealthResultDto>('ai_test_local_connection', { localPort });
}

export async function aiImportLocalModel(
  sourcePath: string,
  localPort = 11435,
): Promise<LocalAiStatusDto> {
  if (!isTauriRuntime()) {
    throw new Error('Importing a .gguf model requires the desktop Tauri app.');
  }
  return invoke<LocalAiStatusDto>('ai_import_local_model', {
    sourcePath,
    localPort,
  });
}

export async function aiOpenModelsFolder(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke('ai_open_models_folder');
}

export async function aiGetStatus(
  localPort = AI_MANIFEST.runtime.port,
): Promise<AiSystemStatusDto> {
  if (!isTauriRuntime()) {
    let running = false;
    if (import.meta.env.MODE !== 'test') {
      try {
        const resp = await fetch('/llama-api/health');
        running = resp.ok;
      } catch {
        running = false;
      }
    }
    const devKeys = readDevApiKeys();
    return {
      local: {
        binary_installed: running,
        model_installed: running,
        builtin_installed: running,
        server_running: running,
        port: localPort,
        active_model: running ? AI_MANIFEST.modelFilename : null,
        models_dir: '%APPDATA%\\LuminaFlow\\models',
        available_models: running ? [AI_MANIFEST.modelFilename] : [],
        custom_models: [],
      },
      cloud_providers: CLOUD_PROVIDER_CATALOG.map((p) => ({
        provider: p.id,
        configured: Boolean(devKeys[p.id]?.trim()),
      })),
    };
  }
  return invoke<AiSystemStatusDto>('ai_get_status', { localPort });
}

export async function aiInstallLocalModel(
  localPort = AI_MANIFEST.runtime.port,
): Promise<LocalAiStatusDto> {
  if (!isTauriRuntime()) {
    throw new Error('Downloading LuminaFlow AI requires the desktop app.');
  }
  return invoke<LocalAiStatusDto>('ai_install_local_model', { localPort });
}

export async function aiStartLocalServer(
  localPort = AI_MANIFEST.runtime.port,
  modelName?: string,
): Promise<LocalAiStatusDto> {
  if (!isTauriRuntime()) {
    throw new Error('Local server requires the desktop app.');
  }
  return invoke<LocalAiStatusDto>('ai_start_local_server', {
    localPort,
    modelName: modelName ?? null,
  });
}

export async function aiStopLocalServer(
  localPort = AI_MANIFEST.runtime.port,
): Promise<LocalAiStatusDto> {
  if (!isTauriRuntime()) {
    throw new Error('Local server requires the desktop app.');
  }
  return invoke<LocalAiStatusDto>('ai_stop_local_server', { localPort });
}

export async function aiSetApiKey(
  provider: string,
  apiKey: string,
): Promise<ProviderKeyStatusDto[]> {
  if (!isTauriRuntime()) {
    const keys = readDevApiKeys();
    keys[provider] = apiKey.trim();
    writeDevApiKeys(keys);
    return CLOUD_PROVIDER_CATALOG.map((p) => ({
      provider: p.id,
      configured: Boolean(keys[p.id]?.trim()),
    }));
  }
  return invoke<ProviderKeyStatusDto[]>('ai_set_api_key', {
    provider,
    apiKey,
  });
}

export async function aiDeleteApiKey(
  provider: string,
): Promise<ProviderKeyStatusDto[]> {
  if (!isTauriRuntime()) {
    const keys = readDevApiKeys();
    delete keys[provider];
    writeDevApiKeys(keys);
    return CLOUD_PROVIDER_CATALOG.map((p) => ({
      provider: p.id,
      configured: Boolean(keys[p.id]?.trim()),
    }));
  }
  return invoke<ProviderKeyStatusDto[]>('ai_delete_api_key', { provider });
}

export async function aiTestCloudProvider(
  provider: string,
  model?: string,
): Promise<LocalHealthResultDto> {
  if (!isTauriRuntime()) {
    const started = performance.now();
    try {
      const res = await callBrowserCloudOnce(
        provider,
        model,
        'Reply with OK.',
        'Ping',
        0,
      );
      return {
        healthy: true,
        latency_ms: Math.round(performance.now() - started),
        message: `Connected to ${res.label}`,
      };
    } catch (err) {
      return {
        healthy: false,
        latency_ms: Math.round(performance.now() - started),
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }
  return invoke<LocalHealthResultDto>('ai_test_cloud_provider', {
    provider,
    model: model ?? null,
  });
}

export async function aiPrewarmLocal(
  selectedProvider?: string,
  selectedModel?: string,
  localPort?: number,
): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>('ai_prewarm_local', {
    localPort: localPort ?? AI_MANIFEST.runtime.port,
    selectedProvider: selectedProvider ?? 'luminaflow',
    selectedModel: selectedModel ?? null,
  });
}

export async function aiCancelActiveTask(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>('ai_cancel_active_task');
}

export async function aiChatStream(
  messages: Array<{ role: string; content: string }>,
  enableLocal: boolean,
  enableOnlyLocal: boolean,
  localPort: number,
  onEvent: (event: AiStreamEvent) => void,
  selectedProvider?: string,
  selectedModel?: string,
): Promise<string> {
  const channel = new Channel<AiStreamEvent>();
  channel.onmessage = onEvent;
  return invoke<string>('ai_chat_stream', {
    messages,
    enableLocal,
    enableOnlyLocal,
    localPort,
    selectedProvider: selectedProvider ?? 'luminaflow',
    selectedModel: selectedModel ?? null,
    onEvent: channel,
  });
}

// ---------------------------------------------------------------------------
// Tactical & Strategic To-Do IPC Wrappers
// ---------------------------------------------------------------------------

export async function listTasks(
  view: TaskView = 'all',
  projectName?: string,
  includeCompleted = true,
): Promise<TaskDto[]> {
  if (!isTauriRuntime()) {
    return fallbackListTasks(view, projectName, includeCompleted);
  }
  return invoke<TaskDto[]>('list_tasks', {
    view,
    project_name: projectName ?? null,
    include_completed: includeCompleted,
  });
}

export async function createTask(input: CreateTaskInput): Promise<TaskDto> {
  if (!isTauriRuntime()) {
    return fallbackCreateTask(input);
  }
  return invoke<TaskDto>('create_task', { input });
}

export async function updateTask(
  id: string,
  input: UpdateTaskInput,
): Promise<TaskDto> {
  if (!isTauriRuntime()) {
    return fallbackUpdateTask(id, input);
  }
  return invoke<TaskDto>('update_task', { id, input });
}

export async function deleteTask(id: string): Promise<void> {
  if (!isTauriRuntime()) {
    fallbackDeleteTask(id);
    return;
  }
  await invoke<void>('delete_task', { id });
}

export async function restoreTask(id: string): Promise<TaskDto> {
  if (!isTauriRuntime()) {
    return fallbackRestoreTask(id);
  }
  return invoke<TaskDto>('restore_task', { id });
}

export async function permanentDeleteTask(id: string): Promise<void> {
  if (!isTauriRuntime()) {
    fallbackPermanentDeleteTask(id);
    return;
  }
  await invoke<void>('permanent_delete_task', { id });
}

export async function emptyTaskTrash(): Promise<void> {
  if (!isTauriRuntime()) {
    fallbackEmptyTaskTrash();
    return;
  }
  await invoke<void>('empty_task_trash');
}

export async function listProjects(): Promise<ProjectSummaryDto[]> {
  if (!isTauriRuntime()) {
    return fallbackListProjects();
  }
  return invoke<ProjectSummaryDto[]>('list_projects');
}

export async function addSubtask(
  taskId: string,
  title: string,
): Promise<SubtaskDto> {
  if (!isTauriRuntime()) {
    return fallbackAddSubtask(taskId, title);
  }
  return invoke<SubtaskDto>('add_subtask', { task_id: taskId, title });
}

export async function toggleSubtask(
  subtaskId: string,
  isCompleted: boolean,
): Promise<SubtaskDto> {
  if (!isTauriRuntime()) {
    return fallbackToggleSubtask(subtaskId, isCompleted);
  }
  return invoke<SubtaskDto>('toggle_subtask', {
    subtask_id: subtaskId,
    is_completed: isCompleted,
  });
}

export async function deleteSubtask(subtaskId: string): Promise<void> {
  if (!isTauriRuntime()) {
    fallbackDeleteSubtask(subtaskId);
    return;
  }
  await invoke<void>('delete_subtask', { subtask_id: subtaskId });
}

export async function setTaskTags(
  taskId: string,
  tagNames: string[],
): Promise<string[]> {
  if (!isTauriRuntime()) {
    return fallbackSetTaskTags(taskId, tagNames);
  }
  return invoke<string[]>('set_task_tags', {
    task_id: taskId,
    tag_names: tagNames,
  });
}

export async function listStrategicGoals(
  includeArchived = false,
): Promise<StrategicGoalDto[]> {
  if (!isTauriRuntime()) {
    return fallbackListStrategicGoals(includeArchived);
  }
  return invoke<StrategicGoalDto[]>('list_strategic_goals', {
    include_archived: includeArchived,
  });
}
