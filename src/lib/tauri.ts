import { Channel, invoke, isTauri } from '@tauri-apps/api/core';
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
  InlineAiAction,
  InlineAiResponse,
  NotebookDto,
  NoteSearchResultDto,
  PageDetailDto,
  PageOrderUpdate,
  PageSummaryDto,
  PartialAppSettings,
  ProjectSummaryDto,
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
  theme: 'dark',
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

function stripThinkTags(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
}

function buildBrowserInlinePrompt(action: InlineAiAction, text: string): {
  system: string;
  user: string;
} {
  if (action === 'structure' || action === 'rewrite') {
    return {
      system: `You are LuminaFlow, an expert note organizer.
Convert messy, unstructured notes into a clean, readable Markdown document.
Rules:
- Group related ideas under clear ## Section Headings.
- Use bullet points (- **Topic:** detail) for facts and notes.
- Turn every task, reminder, or follow-up into a checkbox (- [ ] Task).
- Keep ALL original facts, names, numbers, and dates. Never invent details.
- Output ONLY the structured Markdown note (no intro or outro text).

Example input:
call john tmrw about budget 5k need to finish slides by fri also check server logs cpu high

Example output:
## Key Notes
- **Budget:** Discuss $5k budget with John
- **Server Issue:** High CPU usage observed in logs

## Action Items
- [ ] Call John tomorrow about the $5k budget
- [ ] Finish slides by Friday
- [ ] Check server logs for high CPU usage`,
      user: `Structure these messy notes cleanly:\n\n${text}`,
    };
  }
  if (action === 'structure_meeting') {
    return {
      system:
        'You are LuminaFlow, an expert meeting note organizer. Convert raw meeting notes into clean Markdown with ## Summary, ## Key Decisions & Discussion (- **Topic:** detail), and ## Action Items (- [ ] Task). Preserve all facts and output ONLY the structured Markdown.',
      user: `Organize these meeting notes:\n\n${text}`,
    };
  }
  if (action === 'structure_study') {
    return {
      system:
        'You are LuminaFlow, an expert study note organizer. Convert raw study notes into clean Markdown with ## Core Concepts (- **Term:** explanation), ## Key Takeaways (bullets), and ## Review Checklist (- [ ] topic). Preserve all facts and output ONLY the structured Markdown.',
      user: `Organize these study notes:\n\n${text}`,
    };
  }
  if (action === 'structure_checklist' || action === 'extract_todos') {
    return {
      system:
        'You are LuminaFlow, an expert task extractor. Convert messy notes into a clean, prioritized Markdown checklist grouped under ## High Priority and ## Tasks using `- [ ] Actionable task` items. Output ONLY the Markdown checklist.',
      user: `Turn these notes into an actionable checklist:\n\n${text}`,
    };
  }
  return {
    system:
      'You are LuminaFlow, a concise private assistant. Summarize the text into clear, short bullet points with **bold** lead-ins.',
    user: `Summarize this cleanly:\n\n${text}`,
  };
}

export async function runInlineAiAction(params: {
  action: InlineAiAction;
  text: string;
  page_id?: string;
  enableLocal?: boolean;
  enableOnlyLocal?: boolean;
  localPort?: number;
  onEvent?: (event: AiStreamEvent) => void;
}): Promise<InlineAiResponse> {
  if (!isTauriRuntime()) {
    if (import.meta.env.MODE === 'test') {
      return {
        status: 'deferred_m6',
        message: 'AI Auto-Router wires in M6',
      };
    }
    try {
      const prompt = buildBrowserInlinePrompt(params.action, params.text);
      const resp = await fetch('/llama-api/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'Qwen3.5-0.8B-LuminaFlow-FT.gguf',
          temperature: 0.3,
          stream: false,
          chat_template_kwargs: { enable_thinking: false },
          messages: [
            { role: 'system', content: prompt.system },
            { role: 'user', content: prompt.user },
          ],
        }),
      });
      if (!resp.ok) {
        throw new Error(`Local Qwen server HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const raw = data.choices?.[0]?.message?.content ?? '';
      return {
        status: 'completed',
        result: {
          action: params.action,
          text: stripThinkTags(raw),
          provider: 'local-qwen-3.5-0.8b',
          is_local: true,
        },
      };
    } catch {
      return {
        status: 'deferred_m6',
        message:
          'Local Qwen 3.5 0.8B server is not reachable on port 11435. Start it in Settings.',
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
        enableOnlyLocal: params.enableOnlyLocal ?? true,
        localPort: params.localPort ?? 11435,
      },
    );
    return {
      status: 'completed',
      result: {
        action: params.action,
        text: result.text,
        provider: result.provider,
        is_local: result.provider.startsWith('local'),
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
        message: 'Install LuminaFlow (Qwen 3.5 0.8B) in Settings to use Inline AI.',
      };
    }
    throw err;
  }
}

export const DEFAULT_LOCAL_AI_CONFIG: LocalAiConfigDto = {
  active_model: 'Qwen3.5-0.8B-LuminaFlow-FT.gguf',
  system_prompt:
    'You are LuminaFlow, the friendly built-in private AI assistant inside the LuminaFlow desktop workspace (Notes, To-Dos, and Planning). Your name is LuminaFlow. Be natural, warm, and concise in casual chat. When asked to structure messy notes or make a plan, use clean Markdown (## Headings, bullet points, and - [ ] checklists). Only emit [[ACTION:CREATE_TODO|title=...|priority=p2|notes=...]] or [[ACTION:CREATE_NOTE|title=...|content=...]] when the user explicitly asks to create or save a To-Do or Note.',
  temperature: 0.4,
  context_size: 4096,
  auto_start: true,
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
          message: `Connected to Qwen 3.5 0.8B on 127.0.0.1:${localPort}`,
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

export async function aiGetStatus(localPort = 11435): Promise<AiSystemStatusDto> {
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
    return {
      local: {
        binary_installed: running,
        model_installed: running,
        server_running: running,
        port: localPort,
        active_model: running ? 'Qwen3.5-0.8B-LuminaFlow-FT.gguf' : null,
        models_dir: '%APPDATA%\\LuminaFlow\\models',
        available_models: running ? ['Qwen3.5-0.8B-LuminaFlow-FT.gguf'] : [],
      },
      cloud_providers: [
        { provider: 'gemini', configured: false },
        { provider: 'openrouter', configured: false },
        { provider: 'nvidia_nim', configured: false },
        { provider: 'grok', configured: false },
      ],
    };
  }
  return invoke<AiSystemStatusDto>('ai_get_status', { localPort });
}

export async function aiInstallLocalModel(
  localPort = 11435,
): Promise<LocalAiStatusDto> {
  if (!isTauriRuntime()) {
    throw new Error('Local model installation requires the desktop Tauri app.');
  }
  return invoke<LocalAiStatusDto>('ai_install_local_model', { localPort });
}

export async function aiStartLocalServer(
  localPort = 11435,
  modelName?: string,
): Promise<LocalAiStatusDto> {
  if (!isTauriRuntime()) {
    throw new Error('Local server requires the desktop Tauri app.');
  }
  return invoke<LocalAiStatusDto>('ai_start_local_server', {
    localPort,
    modelName: modelName ?? null,
  });
}

export async function aiStopLocalServer(
  localPort = 11435,
): Promise<LocalAiStatusDto> {
  if (!isTauriRuntime()) {
    throw new Error('Local server requires the desktop Tauri app.');
  }
  return invoke<LocalAiStatusDto>('ai_stop_local_server', { localPort });
}

export async function aiSetApiKey(
  provider: string,
  apiKey: string,
): Promise<ProviderKeyStatusDto[]> {
  if (!isTauriRuntime()) {
    return [
      { provider: 'gemini', configured: provider === 'gemini' && !!apiKey },
      { provider: 'openrouter', configured: provider === 'openrouter' && !!apiKey },
      { provider: 'nvidia_nim', configured: provider === 'nvidia_nim' && !!apiKey },
      { provider: 'grok', configured: provider === 'grok' && !!apiKey },
    ];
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
    return [
      { provider: 'gemini', configured: false },
      { provider: 'openrouter', configured: false },
      { provider: 'nvidia_nim', configured: false },
      { provider: 'grok', configured: false },
    ];
  }
  return invoke<ProviderKeyStatusDto[]>('ai_delete_api_key', { provider });
}

export async function aiChatStream(
  messages: Array<{ role: string; content: string }>,
  enableLocal: boolean,
  enableOnlyLocal: boolean,
  localPort: number,
  onEvent: (event: AiStreamEvent) => void,
): Promise<string> {
  const channel = new Channel<AiStreamEvent>();
  channel.onmessage = onEvent;
  return invoke<string>('ai_chat_stream', {
    messages,
    enableLocal,
    enableOnlyLocal,
    localPort,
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
