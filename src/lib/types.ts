export type AppMode = 'notes' | 'todo' | 'chat' | 'settings';
export type ThemeMode = 'dark' | 'light';
export type AiStatus = 'idle' | 'thinking' | 'streaming';

export interface AppSettingsDto {
  theme: ThemeMode;
  enable_local_models: boolean;
  enable_only_local_models: boolean;
  due_soon_minutes: number;
  quiet_hours_enabled: boolean;
  quiet_hours_start: string;
  quiet_hours_end: string;
  llama_server_port: number;
}

export type PartialAppSettings = Partial<AppSettingsDto>;

export interface AppErrorPayload {
  code: string;
  message: string;
}

export interface NotebookDto {
  id: string;
  title: string;
  color: string;
  icon: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface SectionDto {
  id: string;
  notebook_id: string;
  title: string;
  color: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface PageSummaryDto {
  id: string;
  section_id: string;
  parent_page_id: string | null;
  title: string;
  sort_order: number;
  is_pinned: boolean;
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface PageDetailDto extends PageSummaryDto {
  content_json: string;
  plain_text: string;
}

export interface TagDto {
  id: string;
  name: string;
  color: string;
  page_count: number;
  created_at: string;
}

export interface NoteSearchResultDto {
  page_id: string;
  section_id: string;
  notebook_id: string;
  notebook_title: string;
  section_title: string;
  title: string;
  snippet: string;
  rank: number;
  tags: string[];
  updated_at: string;
}

export type ExportScope = 'page' | 'section' | 'notebook';
export type ExportFormat = 'json' | 'markdown';

export interface ExportResultDto {
  content: string;
  saved_path: string | null;
}

export interface CreateNotebookInput {
  title: string;
  color?: string;
  icon?: string;
}

export interface UpdateNotebookInput {
  id: string;
  title?: string;
  color?: string;
  icon?: string;
  sort_order?: number;
}

export interface CreateSectionInput {
  notebook_id: string;
  title: string;
  color?: string;
}

export interface UpdateSectionInput {
  id: string;
  title?: string;
  color?: string;
  sort_order?: number;
}

export interface CreatePageInput {
  section_id: string;
  parent_page_id?: string | null;
  title?: string;
  content_json?: string;
  plain_text?: string;
}

export interface UpdatePageInput {
  id: string;
  title?: string;
  content_json?: string;
  plain_text?: string;
  parent_page_id?: string | null;
  is_pinned?: boolean;
  sort_order?: number;
  clear_parent?: boolean;
}

export interface SearchNotesInput {
  query: string;
  notebook_id?: string;
  tag?: string;
  limit?: number;
}

export interface ExportNotesInput {
  scope: ExportScope;
  id: string;
  format: ExportFormat;
  dest_path?: string;
}

export type InlineAiAction = 'rewrite' | 'summarize' | 'extract_todos';

export interface AiStreamEvent {
  type: string;
  delta?: string;
  message?: string;
}

export interface InlineAiResultDto {
  action: InlineAiAction;
  text: string;
  created_task_ids?: string[];
  provider?: string;
  model?: string;
  is_local?: boolean;
}

export type InlineAiResponse =
  | { status: 'completed'; result: InlineAiResultDto }
  | { status: 'deferred_m6'; message: string };
