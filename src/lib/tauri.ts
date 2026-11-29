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
  AppSettingsDto,
  CreateNotebookInput,
  CreatePageInput,
  CreateSectionInput,
  CreateTaskInput,
  DeletedNotesDto,
  ExportNotesInput,
  ExportResultDto,
  InlineAiAction,
  InlineAiResponse,
  InlineAiResultDto,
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

export async function runInlineAiAction(params: {
  action: InlineAiAction;
  text: string;
  page_id?: string;
  onEvent?: (event: AiStreamEvent) => void;
}): Promise<InlineAiResponse> {
  if (!isTauriRuntime()) {
    return {
      status: 'deferred_m6',
      message: 'AI Auto-Router wires in M6',
    };
  }

  try {
    const channel = new Channel<AiStreamEvent>();
    if (params.onEvent) {
      channel.onmessage = params.onEvent;
    }
    const result = await invoke<InlineAiResultDto>('run_inline_ai_action', {
      action: params.action,
      text: params.text,
      page_id: params.page_id,
      channel,
    });
    return { status: 'completed', result };
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : typeof err === 'object' && err !== null && 'message' in err
          ? String((err as { message: unknown }).message)
          : String(err);
    if (
      /not found|unknown command|Command .* not found/i.test(msg)
    ) {
      return {
        status: 'deferred_m6',
        message: 'AI Auto-Router wires in M6',
      };
    }
    throw err;
  }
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
