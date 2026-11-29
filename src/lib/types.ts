export type AppMode = 'notes' | 'todo' | 'chat' | 'settings';
export type ThemeMode = 'system' | 'dark' | 'light';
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

export interface DeletedNotebookItem {
  id: string;
  title: string;
  color: string;
  section_count: number;
  page_count: number;
  deleted_at: string;
}

export interface DeletedSectionItem {
  id: string;
  notebook_id: string;
  notebook_title: string;
  title: string;
  color: string;
  page_count: number;
  deleted_at: string;
}

export interface DeletedPageItem {
  id: string;
  section_id: string;
  section_title: string;
  notebook_id: string;
  notebook_title: string;
  parent_page_id: string | null;
  title: string;
  child_count: number;
  deleted_at: string;
}

export interface DeletedNotesDto {
  notebooks: DeletedNotebookItem[];
  sections: DeletedSectionItem[];
  pages: DeletedPageItem[];
}

export interface PageOrderUpdate {
  id: string;
  parent_page_id: string | null;
  sort_order: number;
}

export interface DeleteConfirmTarget {
  kind: 'notebook' | 'section' | 'page' | 'trash';
  id: string;
  title: string;
  childSummary?: string;
  permanent?: boolean;
}

export type CanvasShapeKind = 'rect' | 'circle' | 'triangle' | 'line' | 'arrow';
export type PaperStyle =
  | 'none'
  | 'ruled-narrow'
  | 'ruled-wide'
  | 'grid-small'
  | 'grid-large';

export interface CanvasContainer {
  id: string;
  x: number;
  y: number;
  width: number;
  height?: number;
  isSizeSetByUser?: boolean;
  content: Record<string, unknown>;
}

export interface CanvasShape {
  id: string;
  kind: CanvasShapeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
}

export type InkToolKind = 'pen' | 'pencil' | 'highlighter';

export interface CanvasStroke {
  id: string;
  points: Array<{ x: number; y: number }>;
  color: string;
  width: number;
  isHighlighter?: boolean;
  toolKind?: InkToolKind;
  opacity?: number;
}

export interface OneNoteCanvasDoc {
  type: 'onenote_canvas';
  containers: CanvasContainer[];
  shapes: CanvasShape[];
  strokes: CanvasStroke[];
  paperStyle?: PaperStyle;
  pageColor?: string;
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

export type InlineAiAction =
  | 'structure'
  | 'structure_meeting'
  | 'structure_study'
  | 'structure_checklist'
  | 'rewrite'
  | 'summarize'
  | 'extract_todos';

export interface AiStreamEvent {
  type: string;
  delta?: string;
  provider?: string;
  message?: string;
}

export interface LocalAiConfigDto {
  active_model: string;
  system_prompt: string;
  temperature: number;
  context_size: number;
  auto_start: boolean;
}

export interface LocalHealthResultDto {
  healthy: boolean;
  latency_ms: number;
  message: string;
}

export type ExternalProviderKind = 'openai_compat' | 'gemini' | 'anthropic';

export interface ExternalAiProviderDto {
  id: string;
  name: string;
  kind: ExternalProviderKind;
  base_url: string;
  model_id: string;
  has_api_key: boolean;
}

export interface SaveExternalProviderInput {
  id?: string;
  name: string;
  kind: ExternalProviderKind;
  base_url: string;
  model_id: string;
  api_key?: string;
}

export type AiProviderId = string;

export interface AiTargetSelection {
  provider: AiProviderId;
  modelId?: string;
  label: string;
}

export interface LocalAiStatusDto {
  binary_installed: boolean;
  model_installed: boolean;
  builtin_installed?: boolean;
  server_running: boolean;
  port: number;
  active_model: string | null;
  models_dir: string;
  available_models: string[];
  custom_models?: string[];
}

export interface ProviderKeyStatusDto {
  provider: string;
  configured: boolean;
}

export interface AiSystemStatusDto {
  local: LocalAiStatusDto;
  cloud_providers: ProviderKeyStatusDto[];
}

export interface AiActionProposal {
  id: string;
  kind: 'create_todo' | 'create_note';
  title: string;
  priority?: TaskPriority;
  notes?: string;
  content?: string;
  applied?: boolean;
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

// ---------------------------------------------------------------------------
// Tactical & Strategic To-Do Types
// ---------------------------------------------------------------------------

export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type TaskPriority = 1 | 2 | 3 | 4;
export type TaskView =
  | 'inbox'
  | 'today'
  | 'upcoming'
  | 'project'
  | 'logbook'
  | 'trash'
  | 'all';
export type StrategicCadence = 'weekly' | 'monthly' | 'quarterly' | 'yearly';
export type PaceStatus = 'ahead' | 'on_track' | 'behind';

export interface SubtaskDto {
  id: string;
  task_id: string;
  title: string;
  is_completed: boolean;
  sort_order: number;
  created_at: string;
}

export interface TaskDto {
  id: string;
  title: string;
  notes: string;
  status: TaskStatus;
  priority: TaskPriority;
  project_name: string | null;
  is_inbox: boolean;
  due_at: string | null;
  reminder_at: string | null;
  reminder_sent_at: string | null;
  due_soon_sent_at: string | null;
  completed_at: string | null;
  strategic_goal_id: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
  subtasks: SubtaskDto[];
  tags: string[];
}

export interface ProjectSummaryDto {
  name: string;
  active_count: number;
  total_count: number;
}

export interface CreateTaskInput {
  title: string;
  notes?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  project_name?: string;
  is_inbox?: boolean;
  due_at?: string;
  reminder_at?: string;
  strategic_goal_id?: string;
  sort_order?: number;
  tags?: string[];
}

export interface UpdateTaskInput {
  title?: string;
  notes?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  project_name?: string | null;
  is_inbox?: boolean;
  due_at?: string | null;
  reminder_at?: string | null;
  strategic_goal_id?: string | null;
  sort_order?: number;
}

export interface StrategicGoalDto {
  id: string;
  title: string;
  description: string;
  cadence: StrategicCadence;
  target_count: number;
  unit: string;
  color: string;
  digest_per_week: number;
  last_digest_at: string | null;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
  current_period_count: number;
  pace_status: PaceStatus;
}
