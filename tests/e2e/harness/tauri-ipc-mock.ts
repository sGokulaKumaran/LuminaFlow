export interface AppError {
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
  created_at: string;
}

export interface NoteSearchResultDto {
  page_id: string;
  section_id: string;
  notebook_id: string;
  title: string;
  snippet: string;
  rank: number;
  tags: string[];
  updated_at: string;
}

export interface ExportResultDto {
  content: string;
  saved_path: string | null;
}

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
  status: 'todo' | 'in_progress' | 'done';
  priority: 1 | 2 | 3 | 4;
  project_name: string | null;
  is_inbox: boolean;
  due_at: string | null;
  reminder_at: string | null;
  reminder_sent_at: string | null;
  due_soon_sent_at: string | null;
  completed_at: string | null;
  strategic_goal_id: string | null;
  sort_order: number;
  subtasks: SubtaskDto[];
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface PeriodSeriesPoint {
  period_label: string;
  period_start: string;
  period_end: string;
  actual: number;
  target: number;
  completion_pct: number;
}

export interface HeatmapCell {
  date: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface PaceDto {
  status: 'Ahead' | 'On Track' | 'Behind';
  actual: number;
  expected: number;
  target: number;
  delta: number;
}

export interface GoalAnalyticsDto {
  goal_id: string;
  period_series: PeriodSeriesPoint[];
  heatmap: HeatmapCell[];
  pace: PaceDto;
}

export interface StrategicGoalWithAnalyticsDto {
  id: string;
  title: string;
  description: string;
  cadence: 'weekly' | 'monthly' | 'quarterly' | 'yearly';
  target_count: number;
  unit: string;
  color: string;
  digest_per_week: number;
  last_digest_at: string | null;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
  analytics: GoalAnalyticsDto;
}

export interface CompleteTaskResultDto {
  task: TaskDto;
  goal_progress: GoalAnalyticsDto | null;
}

export interface AppSettingsDto {
  theme: 'dark' | 'light';
  enable_local_models: boolean;
  enable_only_local_models: boolean;
  due_soon_minutes: number;
  quiet_hours_enabled: boolean;
  quiet_hours_start: string;
  quiet_hours_end: string;
  llama_server_port: number;
}

export type PartialAppSettings = Partial<AppSettingsDto>;

export interface ProviderKeyStatusDto {
  provider: 'gemini' | 'openrouter' | 'nvidia_nim' | 'xai_grok';
  configured: boolean;
}

export interface LocalModelDto {
  id: string;
  name: string;
  family: 'llama' | 'mistral' | 'lfm3' | 'custom';
  file_path: string;
  size_bytes: number;
  capability_tag: 'fast' | 'general' | 'coding' | 'reasoning';
  ctx_size: number;
  gpu_layers: number;
  is_active: boolean;
  created_at: string;
}

export interface LlamaServerStatusDto {
  binary_installed: boolean;
  binary_path: string | null;
  running: boolean;
  port: number;
  active_model_id: string | null;
}

export interface DownloadProgressEvent {
  stage: 'resolving' | 'downloading' | 'extracting' | 'completed' | 'error';
  downloaded_bytes: number;
  total_bytes: number | null;
  percentage: number;
  message: string;
}

export interface ChatSessionDto {
  id: string;
  title: string;
  context_type: 'note' | 'task' | 'goal' | null;
  context_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ChatMessageDto {
  id: string;
  session_id: string;
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  provider: string | null;
  model: string | null;
  intent: 'Fast' | 'Reasoning' | 'Coding' | 'General' | null;
  is_local: boolean;
  tool_calls_json: string | null;
  tool_result_json: string | null;
  created_at: string;
}

export interface InlineAiResultDto {
  action: 'rewrite' | 'summarize' | 'extract_todos';
  output_text: string;
  provider: string;
  model: string;
  intent: 'Fast' | 'Reasoning' | 'Coding' | 'General';
  is_local: boolean;
  created_tasks: TaskDto[];
}

export type AiStreamEvent =
  | {
      type: 'route_selected';
      provider: string;
      model: string;
      intent: 'Fast' | 'Reasoning' | 'Coding' | 'General';
      is_local: boolean;
    }
  | { type: 'text_delta'; delta: string }
  | {
      type: 'tool_call';
      tool_name: string;
      arguments: Record<string, unknown>;
      call_id?: string;
    }
  | {
      type: 'tool_result';
      tool_name: string;
      result: unknown;
      is_error: boolean;
      call_id?: string;
    }
  | { type: 'done'; message_id: string; full_text: string }
  | { type: 'error'; code: string; message: string };

export interface NotificationLogEntry {
  id: string;
  title: string;
  body: string;
  category: 'reminder' | 'due_soon' | 'pace_digest' | 'test';
  suppressed: boolean;
  sent_at: string;
  task_id?: string | null;
  goal_id?: string | null;
}

export interface CircuitBreakerSnapshot {
  provider: string;
  state: 'Closed' | 'Open' | 'HalfOpen';
  consecutive_failures: number;
  cooldown_secs: number;
  opened_at_ms: number | null;
}

export interface MockFaultInjection {
  kind: 'http_error' | 'timeout' | 'io_error';
  status?: number;
  message?: string;
}

export interface QueuedToolCall {
  name: string;
  arguments: Record<string, unknown>;
}

export interface NextAiResponseConfig {
  text?: string;
  chunks?: string[];
  toolCalls?: QueuedToolCall[];
}

export interface TauriMockSeed {
  clock?: string | null;
  settings?: PartialAppSettings;
  notebooks?: NotebookDto[];
  sections?: SectionDto[];
  pages?: Array<{
    id: string;
    section_id: string;
    parent_page_id?: string | null;
    title: string;
    content_json?: string;
    plain_text?: string;
    sort_order?: number;
    is_pinned?: boolean;
    tags?: string[];
    created_at?: string;
    updated_at?: string;
  }>;
  tasks?: Array<Partial<TaskDto> & { id: string; title: string }>;
  strategic_goals?: Array<{
    id: string;
    title: string;
    description?: string;
    cadence: 'weekly' | 'monthly' | 'quarterly' | 'yearly';
    target_count: number;
    unit?: string;
    color?: string;
    digest_per_week?: number;
    last_digest_at?: string | null;
    is_archived?: boolean;
    created_at?: string;
    updated_at?: string;
  }>;
  strategic_checkins?: Array<{
    id: string;
    goal_id: string;
    delta: number;
    note?: string;
    source?: 'manual' | 'task_auto';
    task_id?: string | null;
    checked_in_at: string;
  }>;
  api_keys?: Partial<Record<'gemini' | 'openrouter' | 'nvidia_nim' | 'xai_grok', string>>;
  local_models?: LocalModelDto[];
  llama_server?: Partial<LlamaServerStatusDto>;
  chat_sessions?: ChatSessionDto[];
  chat_messages?: ChatMessageDto[];
  virtual_files?: Record<string, number[]>;
}

export interface LuminaTestBridge {
  reset: (seed?: Partial<TauriMockSeed>) => void;
  seed: (patch: Partial<TauriMockSeed>) => void;
  getState: () => Record<string, unknown>;
  setClock: (iso: string | null) => string;
  getClock: () => string;
  runSchedulerTick: () => NotificationLogEntry[];
  getNotificationLog: () => NotificationLogEntry[];
  clearNotificationLog: () => void;
  emitTrayQuickAdd: () => Promise<void>;
  emitEvent: (eventName: string, payload?: unknown) => Promise<void>;
  injectFault: (target: string, fault: MockFaultInjection) => void;
  clearFaults: () => void;
  queueToolCall: (name: string, args: Record<string, unknown>) => void;
  setNextAiResponse: (cfg: NextAiResponseConfig) => void;
  registerVirtualFile: (filePath: string, bytes: number[] | Uint8Array | string) => void;
  getCircuitBreakerState: (provider: string) => CircuitBreakerSnapshot;
}

export interface TauriInternalsLike {
  invoke: <T = unknown>(
    cmd: string,
    args?: Record<string, unknown>,
    options?: unknown,
  ) => Promise<T>;
  transformCallback: (callback: (data: unknown) => void, once?: boolean) => number;
  unregisterCallback: (id: number) => void;
  runCallback: (id: number, data: unknown) => void;
  callbacks: Map<number, (data: unknown) => void>;
  convertFileSrc: (filePath: string, protocol?: string) => string;
  metadata: {
    currentWindow: { label: string };
    currentWebview: { label: string; windowLabel: string };
  };
}

export interface TauriIpcMockRuntime {
  tauriInternals: TauriInternalsLike;
  eventPluginInternals: {
    unregisterListener: (event: string, eventId: number) => void;
  };
  bridge: LuminaTestBridge;
  invoke: TauriInternalsLike['invoke'];
}

export function createTauriIpcMockRuntime(
  initialSeed?: Partial<TauriMockSeed>,
  runtimeOptions?: { persistInSession?: boolean },
): TauriIpcMockRuntime {
  const PROVIDERS = ['gemini', 'openrouter', 'nvidia_nim', 'xai_grok'] as const;
  type ProviderName = (typeof PROVIDERS)[number];
  type IntentName = 'Fast' | 'Reasoning' | 'Coding' | 'General';

  let idCounter = 1;
  function nextId(prefix: string): string {
    const val = idCounter;
    idCounter += 1;
    return `${prefix}-${String(val).padStart(4, '0')}`;
  }

  let clockOverride: string | null = null;
  function formatIsoSec(ms: number): string {
    return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
  }
  function nowMs(): number {
    if (clockOverride) {
      const parsed = Date.parse(clockOverride);
      if (!Number.isNaN(parsed)) return parsed;
    }
    return Date.now();
  }
  function nowIso(): string {
    return formatIsoSec(nowMs());
  }

  function makeErr(code: string, message: string): AppError {
    return { code, message };
  }

  function clone<T>(v: T): T {
    return JSON.parse(JSON.stringify(v)) as T;
  }

  function pick<T = unknown>(
    obj: Record<string, unknown> | undefined | null,
    ...keys: string[]
  ): T | undefined {
    if (!obj || typeof obj !== 'object') return undefined;
    for (const k of keys) {
      if (Object.prototype.hasOwnProperty.call(obj, k) && obj[k] !== undefined) {
        return obj[k] as T;
      }
    }
    return undefined;
  }

  function unwrapArgs(
    rawArgs: Record<string, unknown> | undefined,
    nestedKey?: string,
  ): Record<string, unknown> {
    const base = rawArgs && typeof rawArgs === 'object' ? { ...rawArgs } : {};
    if (nestedKey && base[nestedKey] && typeof base[nestedKey] === 'object') {
      return { ...base, ...(base[nestedKey] as Record<string, unknown>) };
    }
    if (base.input && typeof base.input === 'object') {
      return { ...base, ...(base.input as Record<string, unknown>) };
    }
    if (base.patch && typeof base.patch === 'object') {
      return { ...base, ...(base.patch as Record<string, unknown>) };
    }
    return base;
  }

  function defaultSettings(): AppSettingsDto {
    return {
      theme: 'dark',
      enable_local_models: false,
      enable_only_local_models: false,
      due_soon_minutes: 15,
      quiet_hours_enabled: true,
      quiet_hours_start: '22:00',
      quiet_hours_end: '08:00',
      llama_server_port: 11435,
    };
  }

  interface InternalPage {
    id: string;
    section_id: string;
    parent_page_id: string | null;
    title: string;
    content_json: string;
    plain_text: string;
    sort_order: number;
    is_pinned: boolean;
    created_at: string;
    updated_at: string;
  }

  interface InternalCheckin {
    id: string;
    goal_id: string;
    delta: number;
    note: string;
    source: 'manual' | 'task_auto';
    task_id: string | null;
    checked_in_at: string;
  }

  interface InternalGoal {
    id: string;
    title: string;
    description: string;
    cadence: 'weekly' | 'monthly' | 'quarterly' | 'yearly';
    target_count: number;
    unit: string;
    color: string;
    digest_per_week: number;
    last_digest_at: string | null;
    is_archived: boolean;
    created_at: string;
    updated_at: string;
  }

  interface InternalTask {
    id: string;
    title: string;
    notes: string;
    status: 'todo' | 'in_progress' | 'done';
    priority: 1 | 2 | 3 | 4;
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
  }

  interface BreakerRecord {
    state: 'Closed' | 'Open' | 'HalfOpen';
    consecutive_failures: number;
    cooldown_secs: number;
    opened_at_ms: number | null;
  }

  let settings: AppSettingsDto = defaultSettings();
  let notebooks: NotebookDto[] = [];
  let sections: SectionDto[] = [];
  let pages: InternalPage[] = [];
  let tags: TagDto[] = [];
  let pageTags: Array<{ page_id: string; tag_id: string }> = [];
  let taskTags: Array<{ task_id: string; tag_id: string }> = [];
  let tasks: InternalTask[] = [];
  let subtasks: SubtaskDto[] = [];
  let strategicGoals: InternalGoal[] = [];
  let strategicCheckins: InternalCheckin[] = [];
  let apiKeys: Record<string, string> = {};
  let localModels: LocalModelDto[] = [];
  let llamaStatus: LlamaServerStatusDto = {
    binary_installed: false,
    binary_path: null,
    running: false,
    port: 11435,
    active_model_id: null,
  };
  let chatSessions: ChatSessionDto[] = [];
  let chatMessages: ChatMessageDto[] = [];
  let notificationLog: NotificationLogEntry[] = [];
  let virtualFiles = new Map<string, number[]>();
  let faultQueues = new Map<string, MockFaultInjection[]>();
  let queuedToolCalls: QueuedToolCall[] = [];
  let nextAiResponseQueue: NextAiResponseConfig[] = [];
  let breakers = new Map<string, BreakerRecord>();

  // Callback & Event management
  let nextCallbackId = 1;
  let nextEventId = 1;
  const callbackEntries = new Map<
    number,
    { callback: (data: unknown) => void; once: boolean }
  >();
  const callbacksMap = new Map<number, (data: unknown) => void>();
  const eventListeners = new Map<
    string,
    Array<{ id: number; event: string; target: unknown; callbackId: number }>
  >();

  function getOrCreateBreaker(provider: string): BreakerRecord {
    let rec = breakers.get(provider);
    if (!rec) {
      rec = {
        state: 'Closed',
        consecutive_failures: 0,
        cooldown_secs: 0,
        opened_at_ms: null,
      };
      breakers.set(provider, rec);
    }
    return rec;
  }

  function evaluateBreaker(provider: string): 'Closed' | 'Open' | 'HalfOpen' {
    const rec = getOrCreateBreaker(provider);
    if (rec.state === 'Open' && rec.opened_at_ms !== null) {
      const elapsedSec = (nowMs() - rec.opened_at_ms) / 1000;
      if (elapsedSec >= rec.cooldown_secs) {
        rec.state = 'HalfOpen';
      }
    }
    return rec.state;
  }

  function recordBreakerSuccess(provider: string): void {
    const rec = getOrCreateBreaker(provider);
    rec.state = 'Closed';
    rec.consecutive_failures = 0;
    rec.cooldown_secs = 0;
    rec.opened_at_ms = null;
  }

  function recordBreakerFailure(provider: string): void {
    const rec = getOrCreateBreaker(provider);
    rec.consecutive_failures += 1;
    rec.cooldown_secs = Math.min(
      15 * Math.pow(2, rec.consecutive_failures - 1),
      900,
    );
    rec.opened_at_ms = nowMs();
    rec.state = 'Open';
  }

  function normalizePathKey(filePath: string): string {
    return filePath.replace(/\\/g, '/').trim();
  }

  function upsertTagByName(name: string): TagDto {
    const trimmed = name.trim();
    const existing = tags.find(
      (t) => t.name.toLowerCase() === trimmed.toLowerCase(),
    );
    if (existing) return existing;
    const tag: TagDto = {
      id: nextId('tag'),
      name: trimmed,
      color: '#4F46E5',
      created_at: nowIso(),
    };
    tags.push(tag);
    return tag;
  }

  function getPageTagNames(pageId: string): string[] {
    const tagIds = pageTags
      .filter((pt) => pt.page_id === pageId)
      .map((pt) => pt.tag_id);
    return tagIds
      .map((tid) => tags.find((t) => t.id === tid)?.name)
      .filter((n): n is string => Boolean(n));
  }

  function setPageTagNames(pageId: string, rawTags: string[]): string[] {
    pageTags = pageTags.filter((pt) => pt.page_id !== pageId);
    const seen = new Set<string>();
    const result: string[] = [];
    for (const raw of rawTags) {
      const trimmed = String(raw).trim();
      if (!trimmed) continue;
      const lower = trimmed.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      const tag = upsertTagByName(trimmed);
      pageTags.push({ page_id: pageId, tag_id: tag.id });
      result.push(tag.name);
    }
    return result;
  }

  function getTaskTagNames(taskId: string): string[] {
    const tagIds = taskTags
      .filter((tt) => tt.task_id === taskId)
      .map((tt) => tt.tag_id);
    return tagIds
      .map((tid) => tags.find((t) => t.id === tid)?.name)
      .filter((n): n is string => Boolean(n));
  }

  function setTaskTagNames(taskId: string, rawTags: string[]): void {
    taskTags = taskTags.filter((tt) => tt.task_id !== taskId);
    const seen = new Set<string>();
    for (const raw of rawTags) {
      const trimmed = String(raw).trim();
      if (!trimmed) continue;
      const lower = trimmed.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      const tag = upsertTagByName(trimmed);
      taskTags.push({ task_id: taskId, tag_id: tag.id });
    }
  }

  function extractPlainTextFromTipTap(node: unknown): string {
    if (!node || typeof node !== 'object') return '';
    const obj = node as Record<string, unknown>;
    const parts: string[] = [];
    if (typeof obj.text === 'string') {
      parts.push(obj.text);
    }
    if (Array.isArray(obj.content)) {
      for (const child of obj.content) {
        const t = extractPlainTextFromTipTap(child);
        if (t) parts.push(t);
      }
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }

  function markdownToTipTapJson(markdown: string): string {
    const lines = markdown.split(/\r?\n/);
    const content = lines
      .map((line) => line.trimEnd())
      .filter((line) => line.length > 0)
      .map((line) => {
        const headingMatch = /^(#{1,6})\s+(.*)$/.exec(line);
        if (headingMatch) {
          return {
            type: 'heading',
            attrs: { level: headingMatch[1].length },
            content: [{ type: 'text', text: headingMatch[2] }],
          };
        }
        return {
          type: 'paragraph',
          content: [{ type: 'text', text: line }],
        };
      });
    return JSON.stringify({
      type: 'doc',
      content:
        content.length > 0 ? content : [{ type: 'paragraph', content: [] }],
    });
  }

  function toPageSummary(p: InternalPage): PageSummaryDto {
    return {
      id: p.id,
      section_id: p.section_id,
      parent_page_id: p.parent_page_id,
      title: p.title,
      sort_order: p.sort_order,
      is_pinned: p.is_pinned,
      tags: getPageTagNames(p.id),
      created_at: p.created_at,
      updated_at: p.updated_at,
    };
  }

  function toPageDetail(p: InternalPage): PageDetailDto {
    return {
      ...toPageSummary(p),
      content_json: p.content_json,
      plain_text: p.plain_text,
    };
  }

  function toTaskDto(t: InternalTask): TaskDto {
    const taskSubtasks = subtasks
      .filter((s) => s.task_id === t.id)
      .sort(
        (a, b) =>
          a.sort_order - b.sort_order ||
          a.created_at.localeCompare(b.created_at),
      );
    return {
      ...clone(t),
      subtasks: clone(taskSubtasks),
      tags: getTaskTagNames(t.id),
    };
  }

  function getPeriodRangeUtc(
    cadence: InternalGoal['cadence'],
    refMs: number,
  ): { startMs: number; endMs: number; label: string } {
    const d = new Date(refMs);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    const date = d.getUTCDate();

    if (cadence === 'weekly') {
      // Monday-start ISO week in UTC
      const day = d.getUTCDay(); // 0=Sun..6=Sat
      const diffToMonday = day === 0 ? -6 : 1 - day;
      const startMs = Date.UTC(y, m, date + diffToMonday, 0, 0, 0, 0);
      const endMs = startMs + 7 * 86_400_000;
      const startDate = new Date(startMs);
      const jan1 = Date.UTC(startDate.getUTCFullYear(), 0, 1);
      const weekNum = Math.ceil(
        ((startMs - jan1) / 86_400_000 + new Date(jan1).getUTCDay() + 1) / 7,
      );
      return {
        startMs,
        endMs,
        label: `${startDate.getUTCFullYear()}-W${String(weekNum).padStart(2, '0')}`,
      };
    }

    if (cadence === 'monthly') {
      const startMs = Date.UTC(y, m, 1, 0, 0, 0, 0);
      const endMs = Date.UTC(y, m + 1, 1, 0, 0, 0, 0);
      return {
        startMs,
        endMs,
        label: `${y}-${String(m + 1).padStart(2, '0')}`,
      };
    }

    if (cadence === 'quarterly') {
      const q = Math.floor(m / 3);
      const startMs = Date.UTC(y, q * 3, 1, 0, 0, 0, 0);
      const endMs = Date.UTC(y, (q + 1) * 3, 1, 0, 0, 0, 0);
      return {
        startMs,
        endMs,
        label: `${y}-Q${q + 1}`,
      };
    }

    const startMs = Date.UTC(y, 0, 1, 0, 0, 0, 0);
    const endMs = Date.UTC(y + 1, 0, 1, 0, 0, 0, 0);
    return {
      startMs,
      endMs,
      label: `${y}`,
    };
  }

  function stepPeriodBack(
    cadence: InternalGoal['cadence'],
    currentStartMs: number,
  ): number {
    const d = new Date(currentStartMs);
    if (cadence === 'weekly') return currentStartMs - 7 * 86_400_000;
    if (cadence === 'monthly') {
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1);
    }
    if (cadence === 'quarterly') {
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 3, 1);
    }
    return Date.UTC(d.getUTCFullYear() - 1, 0, 1);
  }

  function computeGoalAnalytics(
    goalId: string,
    periods = 8,
    heatmapWeeks = 12,
  ): GoalAnalyticsDto {
    const goal = strategicGoals.find((g) => g.id === goalId);
    if (!goal) {
      throw makeErr('NOT_FOUND', `Strategic goal not found: ${goalId}`);
    }

    const curMs = nowMs();
    const goalCheckins = strategicCheckins.filter((c) => c.goal_id === goal.id);

    // Build period_series chronologically
    const starts: number[] = [];
    const currentPeriod = getPeriodRangeUtc(goal.cadence, curMs);
    let cursor = currentPeriod.startMs;
    for (let i = 0; i < Math.max(1, periods); i += 1) {
      starts.unshift(cursor);
      cursor = stepPeriodBack(goal.cadence, cursor);
    }

    const period_series: PeriodSeriesPoint[] = starts.map((stMs) => {
      const range = getPeriodRangeUtc(goal.cadence, stMs);
      const actual = goalCheckins.reduce((sum, c) => {
        const ts = Date.parse(c.checked_in_at);
        if (ts >= range.startMs && ts < range.endMs) {
          return sum + c.delta;
        }
        return sum;
      }, 0);
      const clampedActual = Math.max(0, actual);
      return {
        period_label: range.label,
        period_start: formatIsoSec(range.startMs),
        period_end: formatIsoSec(range.endMs),
        actual: clampedActual,
        target: goal.target_count,
        completion_pct: Math.round((clampedActual / goal.target_count) * 100),
      };
    });

    // Build heatmap
    const totalDays = Math.max(7, heatmapWeeks * 7);
    const todayStartMs = Date.UTC(
      new Date(curMs).getUTCFullYear(),
      new Date(curMs).getUTCMonth(),
      new Date(curMs).getUTCDate(),
    );
    const dayCounts = new Map<string, number>();
    for (const c of goalCheckins) {
      const dateStr = c.checked_in_at.slice(0, 10);
      dayCounts.set(dateStr, (dayCounts.get(dateStr) ?? 0) + c.delta);
    }
    const maxDay = Math.max(
      1,
      ...Array.from(dayCounts.values()).map((v) => Math.max(0, v)),
    );
    const heatmap: HeatmapCell[] = [];
    for (let offset = totalDays - 1; offset >= 0; offset -= 1) {
      const dayMs = todayStartMs - offset * 86_400_000;
      const dateStr = new Date(dayMs).toISOString().slice(0, 10);
      const count = Math.max(0, dayCounts.get(dateStr) ?? 0);
      let level: 0 | 1 | 2 | 3 | 4 = 0;
      if (count > 0) {
        const ratio = count / maxDay;
        if (ratio >= 0.75) level = 4;
        else if (ratio >= 0.5) level = 3;
        else if (ratio >= 0.25) level = 2;
        else level = 1;
      }
      heatmap.push({ date: dateStr, count, level });
    }

    // Pace calculation with zero-division guard
    const currentActual =
      period_series[period_series.length - 1]?.actual ?? 0;
    const elapsed = Math.max(0, curMs - currentPeriod.startMs);
    const duration = currentPeriod.endMs - currentPeriod.startMs;
    const expected =
      elapsed === 0 || duration <= 0
        ? 0
        : Number((goal.target_count * (elapsed / duration)).toFixed(2));
    const delta = Number((currentActual - expected).toFixed(2));
    const tolerance = Math.max(0.25, goal.target_count * 0.05);

    let status: PaceDto['status'];
    if (elapsed === 0) {
      status = currentActual > 0 ? 'Ahead' : 'On Track';
    } else if (currentActual > expected + tolerance) {
      status = 'Ahead';
    } else if (currentActual < expected - tolerance) {
      status = 'Behind';
    } else {
      status = 'On Track';
    }

    return {
      goal_id: goal.id,
      period_series,
      heatmap,
      pace: {
        status,
        actual: currentActual,
        expected,
        target: goal.target_count,
        delta,
      },
    };
  }

  function toGoalWithAnalytics(
    g: InternalGoal,
    periods = 8,
    heatmapWeeks = 12,
  ): StrategicGoalWithAnalyticsDto {
    return {
      ...clone(g),
      analytics: computeGoalAnalytics(g.id, periods, heatmapWeeks),
    };
  }

  function applyTaskCompletion(task: InternalTask, completed: boolean): void {
    const ts = nowIso();
    if (completed) {
      task.status = 'done';
      task.completed_at = task.completed_at ?? ts;
      task.updated_at = ts;
      if (task.strategic_goal_id) {
        const exists = strategicCheckins.some(
          (c) => c.source === 'task_auto' && c.task_id === task.id,
        );
        if (!exists) {
          strategicCheckins.push({
            id: nextId('chk'),
            goal_id: task.strategic_goal_id,
            delta: 1,
            note: `Auto check-in from task: ${task.title}`,
            source: 'task_auto',
            task_id: task.id,
            checked_in_at: ts,
          });
        }
      }
    } else {
      if (task.status === 'done') {
        task.status = 'todo';
      }
      task.completed_at = null;
      task.updated_at = ts;
      strategicCheckins = strategicCheckins.filter(
        (c) => !(c.source === 'task_auto' && c.task_id === task.id),
      );
    }
  }

  function isQuietHours(cfg: AppSettingsDto, refMs: number): boolean {
    if (!cfg.quiet_hours_enabled) return false;
    const parseHm = (hm: string): number => {
      const [hStr, mStr] = hm.split(':');
      return Number(hStr) * 60 + Number(mStr);
    };
    const startMin = parseHm(cfg.quiet_hours_start);
    const endMin = parseHm(cfg.quiet_hours_end);
    const d = new Date(refMs);
    const curMin = d.getUTCHours() * 60 + d.getUTCMinutes();
    if (startMin === endMin) return false;
    if (startMin > endMin) {
      return curMin >= startMin || curMin < endMin;
    }
    return curMin >= startMin && curMin < endMin;
  }

  function validateHhMm(value: string): boolean {
    return /^([01]\d|2[0-3]):([0-5]\d)$/.test(value);
  }

  function renderTipTapInline(nodes: unknown[]): string {
    return nodes
      .map((n) => {
        if (!n || typeof n !== 'object') return '';
        const node = n as Record<string, unknown>;
        if (node.type === 'text') {
          let txt = String(node.text ?? '');
          const marks = Array.isArray(node.marks)
            ? (node.marks as Array<Record<string, unknown>>)
            : [];
          for (const mark of marks) {
            if (mark.type === 'bold') txt = `**${txt}**`;
            else if (mark.type === 'italic') txt = `*${txt}*`;
            else if (mark.type === 'code') txt = `\`${txt}\``;
          }
          return txt;
        }
        if (node.type === 'hardBreak') return '  \n';
        if (Array.isArray(node.content)) {
          return renderTipTapInline(node.content);
        }
        return '';
      })
      .join('');
  }

  function renderTipTapBlocks(nodes: unknown[], indent = ''): string {
    const out: string[] = [];
    for (const raw of nodes) {
      if (!raw || typeof raw !== 'object') continue;
      const node = raw as Record<string, unknown>;
      const type = String(node.type ?? '');
      const attrs = (node.attrs ?? {}) as Record<string, unknown>;
      const content = Array.isArray(node.content) ? node.content : [];

      if (type === 'heading') {
        const level = Math.min(6, Math.max(1, Number(attrs.level ?? 1)));
        out.push(`${'#'.repeat(level)} ${renderTipTapInline(content)}`);
      } else if (type === 'paragraph') {
        out.push(`${indent}${renderTipTapInline(content)}`);
      } else if (type === 'codeBlock') {
        const lang = String(attrs.language ?? '');
        const codeText = content
          .map((c) =>
            c && typeof c === 'object'
              ? String((c as Record<string, unknown>).text ?? '')
              : '',
          )
          .join('');
        const fence = codeText.includes('```') ? '````' : '```';
        out.push(`${fence}${lang}\n${codeText}\n${fence}`);
      } else if (type === 'callout') {
        const variantRaw = String(
          attrs.variant ?? attrs.kind ?? attrs.type ?? 'info',
        ).toLowerCase();
        const badge =
          variantRaw === 'warning'
            ? 'WARNING'
            : variantRaw === 'tip'
              ? 'TIP'
              : variantRaw === 'danger' || variantRaw === 'caution'
                ? 'CAUTION'
                : 'NOTE';
        const inner = renderTipTapBlocks(content)
          .split('\n')
          .map((l) => `> ${l}`)
          .join('\n');
        out.push(`> [!${badge}]\n${inner}`);
      } else if (type === 'blockquote') {
        const inner = renderTipTapBlocks(content)
          .split('\n')
          .map((l) => `> ${l}`)
          .join('\n');
        out.push(inner);
      } else if (type === 'taskList') {
        const items: string[] = [];
        for (const itemRaw of content) {
          if (!itemRaw || typeof itemRaw !== 'object') continue;
          const item = itemRaw as Record<string, unknown>;
          const itemAttrs = (item.attrs ?? {}) as Record<string, unknown>;
          const checked = Boolean(itemAttrs.checked);
          const itemContent = Array.isArray(item.content) ? item.content : [];
          const firstPara = itemContent[0] as
            | Record<string, unknown>
            | undefined;
          const firstLine =
            firstPara && Array.isArray(firstPara.content)
              ? renderTipTapInline(firstPara.content)
              : '';
          items.push(`${indent}- [${checked ? 'x' : ' '}] ${firstLine}`);
          if (itemContent.length > 1) {
            const rest = renderTipTapBlocks(
              itemContent.slice(1),
              `${indent}  `,
            );
            if (rest) items.push(rest);
          }
        }
        out.push(items.join('\n'));
      } else if (type === 'bulletList') {
        const items: string[] = [];
        for (const itemRaw of content) {
          if (!itemRaw || typeof itemRaw !== 'object') continue;
          const item = itemRaw as Record<string, unknown>;
          const itemContent = Array.isArray(item.content) ? item.content : [];
          const text = renderTipTapBlocks(itemContent).replace(/\n+/g, ' ');
          items.push(`${indent}- ${text}`);
        }
        out.push(items.join('\n'));
      } else if (type === 'orderedList') {
        const items: string[] = [];
        content.forEach((itemRaw, idx) => {
          if (!itemRaw || typeof itemRaw !== 'object') return;
          const item = itemRaw as Record<string, unknown>;
          const itemContent = Array.isArray(item.content) ? item.content : [];
          const text = renderTipTapBlocks(itemContent).replace(/\n+/g, ' ');
          items.push(`${indent}${idx + 1}. ${text}`);
        });
        out.push(items.join('\n'));
      } else if (type === 'table') {
        const rows: string[][] = [];
        for (const rowRaw of content) {
          if (!rowRaw || typeof rowRaw !== 'object') continue;
          const row = rowRaw as Record<string, unknown>;
          const cells = Array.isArray(row.content) ? row.content : [];
          const rowCells: string[] = [];
          for (const cellRaw of cells) {
            if (!cellRaw || typeof cellRaw !== 'object') continue;
            const cell = cellRaw as Record<string, unknown>;
            const cellContent = Array.isArray(cell.content)
              ? cell.content
              : [];
            const cellText = renderTipTapBlocks(cellContent)
              .replace(/\n+/g, ' ')
              .replace(/\|/g, '\\|')
              .trim();
            rowCells.push(cellText);
          }
          rows.push(rowCells);
        }
        if (rows.length > 0) {
          const colCount = Math.max(...rows.map((r) => r.length), 1);
          const padRow = (r: string[]) =>
            Array.from({ length: colCount }, (_, i) => r[i] ?? '');
          const header = padRow(rows[0]);
          const lines = [
            `| ${header.join(' | ')} |`,
            `| ${header.map(() => '---').join(' | ')} |`,
          ];
          for (const r of rows.slice(1)) {
            lines.push(`| ${padRow(r).join(' | ')} |`);
          }
          out.push(lines.join('\n'));
        }
      } else if (type === 'image') {
        const src = String(attrs.src ?? '');
        const alt = String(attrs.alt ?? '');
        out.push(`![${alt}](${src})`);
      } else if (Array.isArray(node.content)) {
        out.push(renderTipTapBlocks(node.content, indent));
      }
    }
    return out.filter((s) => s.length > 0).join('\n\n');
  }

  function renderPageMarkdown(page: InternalPage): string {
    const tagList = getPageTagNames(page.id);
    const lines: string[] = [`# ${page.title}`];
    if (tagList.length > 0) {
      lines.push(`Tags: ${tagList.map((t) => `#${t}`).join(' ')}`);
    }
    let body = '';
    try {
      const parsed = JSON.parse(page.content_json) as Record<string, unknown>;
      if (parsed && Array.isArray(parsed.content)) {
        body = renderTipTapBlocks(parsed.content);
      }
    } catch {
      body = '';
    }
    if (!body && page.plain_text) {
      body = page.plain_text;
    }
    if (body) lines.push(body);
    return lines.join('\n\n');
  }

  function sanitizeSearchTokens(query: string): string[] {
    const cleaned = query
      .replace(/["'()*:+\-^{}[\]~]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) return [];
    const operators = new Set(['OR', 'AND', 'NOT', 'NEAR']);
    return cleaned
      .split(' ')
      .map((tok) => tok.trim())
      .filter((tok) => tok.length > 0 && !operators.has(tok.toUpperCase()))
      .map((tok) => tok.toLowerCase());
  }

  function classifyIntent(prompt: string, contextHint?: string): IntentName {
    const combined = `${prompt} ${contextHint ?? ''}`;
    const lower = combined.toLowerCase();
    if (
      combined.includes('```') ||
      /(error\[|traceback|exception|typeerror)/i.test(combined) ||
      /\b(refactor|rust|typescript|sql|regex|bug|function|compile|test|api|schema|diff)\b/i.test(
        lower,
      )
    ) {
      return 'Coding';
    }
    if (
      prompt.length > 280 ||
      /\b(analyze|compare|strategy|tradeoff|plan|roadmap|why|prove|step by step|design|architecture|prioritize)\b/i.test(
        lower,
      )
    ) {
      return 'Reasoning';
    }
    if (
      prompt.length <= 120 &&
      /\b(rewrite|summarize|fix grammar|shorten|bullet)\b/i.test(lower)
    ) {
      return 'Fast';
    }
    if (prompt.trim().length <= 120 && !/\b(task|note|goal|create|list|search)\b/i.test(lower)) {
      return 'Fast';
    }
    return 'General';
  }

  function defaultModelForProvider(
    provider: string,
    intent: IntentName,
  ): string {
    if (provider === 'llama_server') {
      const active =
        localModels.find((m) => m.id === llamaStatus.active_model_id) ??
        localModels.find((m) => m.is_active) ??
        localModels[0];
      return active ? active.name : 'local-gguf';
    }
    if (provider === 'gemini') {
      return intent === 'Reasoning' || intent === 'Coding'
        ? 'gemini-2.5-pro'
        : 'gemini-2.5-flash';
    }
    if (provider === 'openrouter') {
      return intent === 'Fast'
        ? 'openai/gpt-4o-mini'
        : 'anthropic/claude-3.5-sonnet';
    }
    if (provider === 'xai_grok') {
      return intent === 'Fast' ? 'grok-3-mini' : 'grok-3';
    }
    return intent === 'Coding'
      ? 'qwen/qwen2.5-coder-32b-instruct'
      : 'meta/llama-3.3-70b-instruct';
  }

  function deliverEnvelopeToCallbackId(cbId: number, events: unknown[]): void {
    for (let i = 0; i < events.length; i += 1) {
      runCallback(cbId, { message: events[i], index: i });
    }
    runCallback(cbId, { end: true, index: events.length });
  }

  async function deliverToChannel(
    channelArg: unknown,
    events: unknown[],
  ): Promise<void> {
    if (channelArg === undefined || channelArg === null) return;

    await Promise.resolve();

    if (typeof channelArg === 'string' && channelArg.startsWith('__CHANNEL__:')) {
      const cbId = Number(channelArg.slice('__CHANNEL__:'.length));
      deliverEnvelopeToCallbackId(cbId, events);
      return;
    }

    if (typeof channelArg === 'object') {
      const chObj = channelArg as Record<string, unknown>;
      if (typeof chObj.__TAURI_TO_IPC_KEY__ === 'function') {
        const serialized = (chObj.__TAURI_TO_IPC_KEY__ as () => unknown)();
        if (
          typeof serialized === 'string' &&
          serialized.startsWith('__CHANNEL__:')
        ) {
          const cbId = Number(serialized.slice('__CHANNEL__:'.length));
          deliverEnvelopeToCallbackId(cbId, events);
          return;
        }
      }
      if (typeof chObj.toJSON === 'function') {
        const serialized = chObj.toJSON();
        if (
          typeof serialized === 'string' &&
          serialized.startsWith('__CHANNEL__:')
        ) {
          const cbId = Number(serialized.slice('__CHANNEL__:'.length));
          deliverEnvelopeToCallbackId(cbId, events);
          return;
        }
      }
      if (typeof chObj.onmessage === 'function') {
        const fn = chObj.onmessage as (msg: unknown) => void;
        for (const evt of events) {
          fn(evt);
        }
        return;
      }
      if (typeof chObj.id === 'number') {
        if (chObj.envelope === true) {
          deliverEnvelopeToCallbackId(chObj.id, events);
        } else {
          for (const evt of events) {
            runCallback(chObj.id, evt);
          }
        }
        return;
      }
    }

    if (typeof channelArg === 'number') {
      for (const evt of events) {
        runCallback(channelArg, evt);
      }
      return;
    }

    if (typeof channelArg === 'function') {
      const fn = channelArg as (msg: unknown) => void;
      for (const evt of events) {
        fn(evt);
      }
    }
  }

  function emitTauriEvent(
    eventName: string,
    payload?: unknown,
    targetLabel?: string,
  ): Promise<void> {
    const list = eventListeners.get(eventName) ?? [];
    const matching = list.filter((item) => {
      if (!targetLabel) return true;
      if (
        item.target &&
        typeof item.target === 'object' &&
        (item.target as Record<string, unknown>).kind === 'AnyLabel'
      ) {
        return (
          (item.target as Record<string, unknown>).label === targetLabel
        );
      }
      return true;
    });
    return new Promise((resolve) => {
      setTimeout(() => {
        for (const item of [...matching]) {
          runCallback(item.callbackId, {
            event: eventName,
            id: item.id,
            payload: payload ?? null,
          });
        }
        resolve();
      }, 0);
    });
  }

  function transformCallback(
    callback: (data: unknown) => void,
    once = false,
  ): number {
    const id = nextCallbackId;
    nextCallbackId += 1;
    callbackEntries.set(id, { callback, once });
    callbacksMap.set(id, callback);
    return id;
  }

  function unregisterCallback(id: number): void {
    callbackEntries.delete(id);
    callbacksMap.delete(id);
  }

  function runCallback(id: number, data: unknown): void {
    const entry = callbackEntries.get(id);
    if (!entry) return;
    if (entry.once) {
      unregisterCallback(id);
    }
    entry.callback(data);
  }

  // Synchronous command implementations (called by both invoke & agentic tools)
  function cmdCreateTask(args: Record<string, unknown>): TaskDto {
    const title = String(pick<string>(args, 'title') ?? '').trim();
    if (!title) {
      throw makeErr('VALIDATION_ERROR', 'Task title cannot be empty');
    }
    const rawPriority = pick<number>(args, 'priority') ?? 4;
    if (![1, 2, 3, 4].includes(rawPriority)) {
      throw makeErr('VALIDATION_ERROR', 'Task priority must be 1..4');
    }
    const status = (pick<string>(args, 'status') ?? 'todo') as InternalTask['status'];
    if (!['todo', 'in_progress', 'done'].includes(status)) {
      throw makeErr('VALIDATION_ERROR', `Invalid task status: ${status}`);
    }
    const strategicGoalId =
      pick<string | null>(args, 'strategic_goal_id', 'strategicGoalId') ?? null;
    if (
      strategicGoalId &&
      !strategicGoals.some((g) => g.id === strategicGoalId)
    ) {
      throw makeErr(
        'NOT_FOUND',
        `Strategic goal not found: ${strategicGoalId}`,
      );
    }
    const projectName =
      pick<string | null>(args, 'project_name', 'projectName') ?? null;
    const dueAt = pick<string | null>(args, 'due_at', 'dueAt') ?? null;
    const reminderAt =
      pick<string | null>(args, 'reminder_at', 'reminderAt') ?? null;
    const ts = nowIso();
    const task: InternalTask = {
      id: nextId('task'),
      title,
      notes: String(pick<string>(args, 'notes') ?? ''),
      status,
      priority: rawPriority as 1 | 2 | 3 | 4,
      project_name: projectName,
      is_inbox: !projectName && !dueAt,
      due_at: dueAt,
      reminder_at: reminderAt,
      reminder_sent_at: null,
      due_soon_sent_at: null,
      completed_at: status === 'done' ? ts : null,
      strategic_goal_id: strategicGoalId,
      sort_order: pick<number>(args, 'sort_order', 'sortOrder') ?? tasks.length,
      created_at: ts,
      updated_at: ts,
    };
    tasks.push(task);

    const rawTags = pick<string[]>(args, 'tags');
    if (Array.isArray(rawTags)) {
      setTaskTagNames(task.id, rawTags);
    }
    const rawSubtasks = pick<string[]>(args, 'subtasks');
    if (Array.isArray(rawSubtasks)) {
      rawSubtasks.forEach((stTitle, idx) => {
        const clean = String(stTitle).trim();
        if (clean) {
          subtasks.push({
            id: nextId('sub'),
            task_id: task.id,
            title: clean,
            is_completed: false,
            sort_order: idx,
            created_at: ts,
          });
        }
      });
    }
    if (status === 'done') {
      applyTaskCompletion(task, true);
    }
    return toTaskDto(task);
  }

  function cmdUpdateTask(args: Record<string, unknown>): TaskDto {
    const id = pick<string>(args, 'id', 'task_id', 'taskId');
    const task = tasks.find((t) => t.id === id);
    if (!task) {
      throw makeErr('NOT_FOUND', `Task not found: ${String(id)}`);
    }
    const prevStatus = task.status;

    const title = pick<string>(args, 'title');
    if (title !== undefined) {
      const clean = title.trim();
      if (!clean) throw makeErr('VALIDATION_ERROR', 'Task title cannot be empty');
      task.title = clean;
    }
    const notes = pick<string>(args, 'notes');
    if (notes !== undefined) task.notes = String(notes);

    const priority = pick<number>(args, 'priority');
    if (priority !== undefined) {
      if (![1, 2, 3, 4].includes(priority)) {
        throw makeErr('VALIDATION_ERROR', 'Task priority must be 1..4');
      }
      task.priority = priority as 1 | 2 | 3 | 4;
    }

    const projectName = pick<string | null>(
      args,
      'project_name',
      'projectName',
    );
    if (projectName !== undefined) task.project_name = projectName;

    const dueAt = pick<string | null>(args, 'due_at', 'dueAt');
    if (dueAt !== undefined) {
      if (dueAt !== task.due_at) task.due_soon_sent_at = null;
      task.due_at = dueAt;
    }

    const reminderAt = pick<string | null>(args, 'reminder_at', 'reminderAt');
    if (reminderAt !== undefined) {
      if (reminderAt !== task.reminder_at) task.reminder_sent_at = null;
      task.reminder_at = reminderAt;
    }

    const goalId = pick<string | null>(
      args,
      'strategic_goal_id',
      'strategicGoalId',
    );
    if (goalId !== undefined) {
      if (goalId !== null && !strategicGoals.some((g) => g.id === goalId)) {
        throw makeErr('NOT_FOUND', `Strategic goal not found: ${goalId}`);
      }
      task.strategic_goal_id = goalId;
    }

    const sortOrder = pick<number>(args, 'sort_order', 'sortOrder');
    if (sortOrder !== undefined) task.sort_order = sortOrder;

    const rawTags = pick<string[]>(args, 'tags');
    if (Array.isArray(rawTags)) setTaskTagNames(task.id, rawTags);

    task.is_inbox = !task.project_name && !task.due_at;
    task.updated_at = nowIso();

    const nextStatus = pick<InternalTask['status']>(args, 'status');
    if (nextStatus !== undefined) {
      if (!['todo', 'in_progress', 'done'].includes(nextStatus)) {
        throw makeErr('VALIDATION_ERROR', `Invalid task status: ${nextStatus}`);
      }
      if (nextStatus === 'done' && prevStatus !== 'done') {
        applyTaskCompletion(task, true);
      } else if (nextStatus !== 'done' && prevStatus === 'done') {
        applyTaskCompletion(task, false);
        task.status = nextStatus;
      } else {
        task.status = nextStatus;
      }
    }

    return toTaskDto(task);
  }

  function cmdCompleteTask(args: Record<string, unknown>): CompleteTaskResultDto {
    const id = pick<string>(args, 'id', 'task_id', 'taskId');
    const task = tasks.find((t) => t.id === id);
    if (!task) {
      throw makeErr('NOT_FOUND', `Task not found: ${String(id)}`);
    }
    const completed = pick<boolean>(args, 'completed') ?? true;
    applyTaskCompletion(task, Boolean(completed));
    return {
      task: toTaskDto(task),
      goal_progress: task.strategic_goal_id
        ? computeGoalAnalytics(task.strategic_goal_id)
        : null,
    };
  }

  function cmdListTasks(args: Record<string, unknown>): TaskDto[] {
    const smartView =
      pick<string>(args, 'smart_view', 'smartView') ?? 'all';
    const includeCompleted =
      pick<boolean>(args, 'include_completed', 'includeCompleted') ?? false;
    const statusFilter = pick<string>(args, 'status');
    const projectFilter = pick<string>(args, 'project_name', 'projectName');
    const goalFilter = pick<string>(
      args,
      'strategic_goal_id',
      'strategicGoalId',
    );
    const tagFilter = pick<string>(args, 'tag');
    const limit = pick<number>(args, 'limit');

    const todayStr = nowIso().slice(0, 10);
    let result = tasks.filter((t) => {
      if (!includeCompleted && t.status === 'done' && statusFilter !== 'done') {
        return false;
      }
      if (statusFilter && t.status !== statusFilter) return false;
      if (projectFilter && t.project_name !== projectFilter) return false;
      if (goalFilter && t.strategic_goal_id !== goalFilter) return false;
      if (tagFilter) {
        const names = getTaskTagNames(t.id).map((n) => n.toLowerCase());
        if (!names.includes(tagFilter.toLowerCase())) return false;
      }

      if (smartView === 'inbox') {
        return t.is_inbox;
      }
      if (smartView === 'today') {
        if (!t.due_at) return false;
        const dueDay = t.due_at.slice(0, 10);
        return t.status === 'done' ? dueDay === todayStr : dueDay <= todayStr;
      }
      if (smartView === 'upcoming') {
        if (!t.due_at) return false;
        return t.due_at.slice(0, 10) > todayStr;
      }
      if (smartView === 'projects') {
        return Boolean(t.project_name && t.project_name.trim().length > 0);
      }
      return true;
    });

    result.sort((a, b) => {
      if (smartView === 'upcoming') {
        return (a.due_at ?? '').localeCompare(b.due_at ?? '');
      }
      return a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at);
    });

    if (typeof limit === 'number' && limit > 0) {
      result = result.slice(0, limit);
    }
    return result.map(toTaskDto);
  }

  function cmdCreateStrategicGoal(
    args: Record<string, unknown>,
  ): StrategicGoalWithAnalyticsDto {
    const title = String(pick<string>(args, 'title') ?? '').trim();
    if (!title) {
      throw makeErr('VALIDATION_ERROR', 'Goal title cannot be empty');
    }
    const cadence = pick<InternalGoal['cadence']>(args, 'cadence');
    if (
      !cadence ||
      !['weekly', 'monthly', 'quarterly', 'yearly'].includes(cadence)
    ) {
      throw makeErr('VALIDATION_ERROR', `Invalid cadence: ${String(cadence)}`);
    }
    const targetCount = Number(
      pick<number>(args, 'target_count', 'targetCount') ?? 0,
    );
    if (!Number.isFinite(targetCount) || targetCount <= 0) {
      throw makeErr('VALIDATION_ERROR', 'target_count must be > 0');
    }
    const digestPerWeek = Number(
      pick<number>(args, 'digest_per_week', 'digestPerWeek') ?? 3,
    );
    if (digestPerWeek < 0 || digestPerWeek > 7) {
      throw makeErr('VALIDATION_ERROR', 'digest_per_week must be 0..7');
    }
    const ts = nowIso();
    const goal: InternalGoal = {
      id: nextId('goal'),
      title,
      description: String(pick<string>(args, 'description') ?? ''),
      cadence,
      target_count: Math.trunc(targetCount),
      unit: String(pick<string>(args, 'unit') ?? 'times'),
      color: String(pick<string>(args, 'color') ?? '#4F46E5'),
      digest_per_week: Math.trunc(digestPerWeek),
      last_digest_at: null,
      is_archived: false,
      created_at: ts,
      updated_at: ts,
    };
    strategicGoals.push(goal);
    return toGoalWithAnalytics(goal);
  }

  function cmdSearchNotes(args: Record<string, unknown>): NoteSearchResultDto[] {
    const rawQuery = String(pick<string>(args, 'query') ?? '');
    const tokens = sanitizeSearchTokens(rawQuery);
    if (tokens.length === 0) return [];

    const notebookFilter = pick<string>(args, 'notebook_id', 'notebookId');
    const tagFilter = pick<string>(args, 'tag');
    const limit = pick<number>(args, 'limit') ?? 25;

    const results: NoteSearchResultDto[] = [];
    for (const page of pages) {
      const section = sections.find((s) => s.id === page.section_id);
      if (!section) continue;
      if (notebookFilter && section.notebook_id !== notebookFilter) continue;

      const pageTagNames = getPageTagNames(page.id);
      if (
        tagFilter &&
        !pageTagNames.some((t) => t.toLowerCase() === tagFilter.toLowerCase())
      ) {
        continue;
      }

      const haystack = `${page.title}\n${page.plain_text}\n${pageTagNames.join(' ')}`.toLowerCase();
      if (!tokens.every((tok) => haystack.includes(tok))) continue;

      let score = 0;
      const titleLower = page.title.toLowerCase();
      const bodyLower = page.plain_text.toLowerCase();
      for (const tok of tokens) {
        if (titleLower.includes(tok)) score += 3;
        if (bodyLower.includes(tok)) score += 1;
      }

      // Build snippet
      let snippet = page.plain_text.slice(0, 120);
      const firstTok = tokens[0];
      const idx = bodyLower.indexOf(firstTok);
      if (idx >= 0) {
        const start = Math.max(0, idx - 24);
        const end = Math.min(page.plain_text.length, idx + firstTok.length + 48);
        const rawSlice = page.plain_text.slice(start, end);
        const re = new RegExp(
          `(${firstTok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`,
          'ig',
        );
        snippet = `${start > 0 ? '...' : ''}${rawSlice.replace(re, '[$1]')}${end < page.plain_text.length ? '...' : ''}`;
      }

      results.push({
        page_id: page.id,
        section_id: page.section_id,
        notebook_id: section.notebook_id,
        title: page.title,
        snippet: snippet || `[${page.title}]`,
        rank: -score,
        tags: pageTagNames,
        updated_at: page.updated_at,
      });
    }

    results.sort(
      (a, b) => a.rank - b.rank || b.updated_at.localeCompare(a.updated_at),
    );
    return results.slice(0, limit);
  }

  function ensureDefaultNotebookSection(): string {
    if (sections.length > 0) return sections[0].id;
    const ts = nowIso();
    let nb = notebooks[0];
    if (!nb) {
      nb = {
        id: nextId('nb'),
        title: 'Inbox Notebook',
        color: '#4F46E5',
        icon: 'book',
        sort_order: 0,
        created_at: ts,
        updated_at: ts,
      };
      notebooks.push(nb);
    }
    const sec: SectionDto = {
      id: nextId('sec'),
      notebook_id: nb.id,
      title: 'Quick Notes',
      color: '#22D3EE',
      sort_order: 0,
      created_at: ts,
      updated_at: ts,
    };
    sections.push(sec);
    return sec.id;
  }

  function executeAgentTool(
    toolName: string,
    rawArgs: Record<string, unknown>,
  ): { result: unknown; is_error: boolean } {
    try {
      const args = unwrapArgs(rawArgs);
      if (toolName === 'create_task') {
        return { result: cmdCreateTask(args), is_error: false };
      }
      if (toolName === 'update_task') {
        return { result: cmdUpdateTask(args), is_error: false };
      }
      if (toolName === 'list_tasks') {
        const list = cmdListTasks(args);
        return { result: { tasks: list, total: list.length }, is_error: false };
      }
      if (toolName === 'complete_task') {
        const res = cmdCompleteTask(args);
        return {
          result: {
            task: res.task,
            goal_updated: res.goal_progress
              ? {
                  goal_id: res.goal_progress.goal_id,
                  new_period_actual: res.goal_progress.pace.actual,
                }
              : null,
          },
          is_error: false,
        };
      }
      if (toolName === 'create_note') {
        const title = String(pick<string>(args, 'title') ?? '').trim();
        const markdownBody = String(
          pick<string>(args, 'markdown_body', 'markdownBody') ?? '',
        );
        if (!title) throw makeErr('VALIDATION_ERROR', 'Note title is required');
        let sectionId = pick<string>(args, 'section_id', 'sectionId');
        const notebookId = pick<string>(args, 'notebook_id', 'notebookId');
        if (!sectionId && notebookId) {
          sectionId = sections.find((s) => s.notebook_id === notebookId)?.id;
        }
        if (!sectionId) {
          sectionId = ensureDefaultNotebookSection();
        }
        const ts = nowIso();
        const page: InternalPage = {
          id: nextId('page'),
          section_id: sectionId,
          parent_page_id:
            pick<string | null>(args, 'parent_page_id', 'parentPageId') ?? null,
          title,
          content_json: markdownToTipTapJson(markdownBody),
          plain_text: markdownBody.trim(),
          sort_order: pages.filter((p) => p.section_id === sectionId).length,
          is_pinned: false,
          created_at: ts,
          updated_at: ts,
        };
        pages.push(page);
        const rawTags = pick<string[]>(args, 'tags');
        if (Array.isArray(rawTags)) setPageTagNames(page.id, rawTags);
        return {
          result: {
            page_id: page.id,
            section_id: page.section_id,
            title: page.title,
          },
          is_error: false,
        };
      }
      if (toolName === 'append_to_note') {
        const pageId = pick<string>(args, 'page_id', 'pageId');
        const page = pages.find((p) => p.id === pageId);
        if (!page) throw makeErr('NOT_FOUND', `Page not found: ${String(pageId)}`);
        const markdownBody = String(
          pick<string>(args, 'markdown_body', 'markdownBody') ?? '',
        );
        try {
          const existing = JSON.parse(page.content_json) as {
            type?: string;
            content?: unknown[];
          };
          const appended = JSON.parse(markdownToTipTapJson(markdownBody)) as {
            content?: unknown[];
          };
          page.content_json = JSON.stringify({
            type: 'doc',
            content: [
              ...(Array.isArray(existing.content) ? existing.content : []),
              ...(Array.isArray(appended.content) ? appended.content : []),
            ],
          });
        } catch {
          page.content_json = markdownToTipTapJson(
            `${page.plain_text}\n${markdownBody}`,
          );
        }
        page.plain_text = [page.plain_text, markdownBody.trim()]
          .filter(Boolean)
          .join('\n');
        page.updated_at = nowIso();
        return {
          result: { page_id: page.id, updated_at: page.updated_at },
          is_error: false,
        };
      }
      if (toolName === 'search_notes') {
        const results = cmdSearchNotes(args);
        return { result: { results }, is_error: false };
      }
      if (toolName === 'create_strategic_goal') {
        const goal = cmdCreateStrategicGoal(args);
        return { result: goal, is_error: false };
      }
      return {
        result: makeErr('UNKNOWN_TOOL', `Unknown agentic tool: ${toolName}`),
        is_error: true,
      };
    } catch (err) {
      return { result: err, is_error: true };
    }
  }

  function selectRouteCandidate(intent: IntentName): {
    provider: string;
    model: string;
    is_local: boolean;
  } {
    const isLocalReady =
      llamaStatus.running &&
      Boolean(llamaStatus.active_model_id) &&
      localModels.some((m) => m.id === llamaStatus.active_model_id);

    const cloudCandidates = ((): ProviderName[] => {
      if (intent === 'Fast') {
        return ['gemini', 'openrouter', 'xai_grok', 'nvidia_nim'];
      }
      return ['gemini', 'openrouter', 'xai_grok', 'nvidia_nim'];
    })();

    const configuredCloud = cloudCandidates.filter((p) => Boolean(apiKeys[p]));

    if (settings.enable_only_local_models) {
      if (!isLocalReady) {
        throw makeErr(
          'LOCAL_ONLY_UNAVAILABLE',
          'Enable Only Local Models is active, but llama-server is not running with an active GGUF model.',
        );
      }
      return {
        provider: 'llama_server',
        model: defaultModelForProvider('llama_server', intent),
        is_local: true,
      };
    }

    const tryCloud = (): {
      provider: string;
      model: string;
      is_local: boolean;
    } | null => {
      for (const provider of configuredCloud) {
        const bState = evaluateBreaker(provider);
        if (bState === 'Open') continue;

        const queue = faultQueues.get(provider);
        const fault = queue?.shift();
        if (fault) {
          const status = fault.status ?? (fault.kind === 'timeout' ? 504 : 500);
          if (status === 401) {
            throw makeErr(
              'AUTH_ERROR',
              fault.message ?? `Authentication failed (401) for ${provider}`,
            );
          }
          if (
            status === 429 ||
            status === 402 ||
            status === 403 ||
            status >= 500 ||
            fault.kind === 'timeout'
          ) {
            recordBreakerFailure(provider);
            continue;
          }
        }

        recordBreakerSuccess(provider);
        return {
          provider,
          model: defaultModelForProvider(provider, intent),
          is_local: false,
        };
      }
      return null;
    };

    if (settings.enable_local_models && intent === 'Fast') {
      if (isLocalReady) {
        const localFault = faultQueues.get('llama_server')?.shift();
        if (!localFault) {
          return {
            provider: 'llama_server',
            model: defaultModelForProvider('llama_server', intent),
            is_local: true,
          };
        }
      }
      const cloud = tryCloud();
      if (cloud) return cloud;
      throw makeErr(
        'NO_HEALTHY_PROVIDER',
        'No healthy local or cloud provider available for Fast intent.',
      );
    }

    const cloud = tryCloud();
    if (cloud) return cloud;

    if (settings.enable_local_models && isLocalReady) {
      return {
        provider: 'llama_server',
        model: defaultModelForProvider('llama_server', intent),
        is_local: true,
      };
    }

    throw makeErr(
      'NO_HEALTHY_CLOUD_PROVIDER',
      configuredCloud.length === 0
        ? 'No cloud provider API key is configured. Add an API key or enable local models.'
        : 'All configured cloud providers are currently in circuit-breaker cooldown.',
    );
  }

  function resetState(seed?: Partial<TauriMockSeed>): void {
    idCounter = 1;
    clockOverride = null;
    settings = defaultSettings();
    notebooks = [];
    sections = [];
    pages = [];
    tags = [];
    pageTags = [];
    taskTags = [];
    tasks = [];
    subtasks = [];
    strategicGoals = [];
    strategicCheckins = [];
    apiKeys = {};
    localModels = [];
    llamaStatus = {
      binary_installed: false,
      binary_path: null,
      running: false,
      port: settings.llama_server_port,
      active_model_id: null,
    };
    chatSessions = [];
    chatMessages = [];
    notificationLog = [];
    virtualFiles = new Map();
    faultQueues = new Map();
    queuedToolCalls = [];
    nextAiResponseQueue = [];
    breakers = new Map();

    applySeedPatch(seed);
  }

  function applySeedPatch(seed?: Partial<TauriMockSeed>): void {
    if (!seed) return;
    if (seed.clock !== undefined) clockOverride = seed.clock;
    if (seed.settings) {
      settings = { ...settings, ...seed.settings };
      if (!llamaStatus.running && seed.settings.llama_server_port !== undefined) {
        llamaStatus.port = settings.llama_server_port;
      }
    }
    if (seed.notebooks) {
      for (const nb of seed.notebooks) notebooks.push(clone(nb));
    }
    if (seed.sections) {
      for (const sec of seed.sections) sections.push(clone(sec));
    }
    if (seed.api_keys) {
      apiKeys = { ...apiKeys, ...seed.api_keys };
    }
    if (seed.local_models) {
      for (const m of seed.local_models) localModels.push(clone(m));
    }
    if (seed.llama_server) {
      llamaStatus = { ...llamaStatus, ...seed.llama_server };
    }
    if (seed.chat_sessions) {
      for (const cs of seed.chat_sessions) chatSessions.push(clone(cs));
    }
    if (seed.chat_messages) {
      for (const cm of seed.chat_messages) chatMessages.push(clone(cm));
    }
    if (seed.virtual_files) {
      for (const [p, bytes] of Object.entries(seed.virtual_files)) {
        virtualFiles.set(normalizePathKey(p), [...bytes]);
      }
    }
    if (seed.pages) {
      for (const p of seed.pages) {
        const ts = p.created_at ?? nowIso();
        const contentJson =
          p.content_json ?? '{"type":"doc","content":[{"type":"paragraph"}]}';
        let plainText = p.plain_text ?? '';
        if (!plainText && contentJson) {
          try {
            plainText = extractPlainTextFromTipTap(JSON.parse(contentJson));
          } catch {
            plainText = '';
          }
        }
        pages.push({
          id: p.id,
          section_id: p.section_id,
          parent_page_id: p.parent_page_id ?? null,
          title: p.title,
          content_json: contentJson,
          plain_text: plainText,
          sort_order: p.sort_order ?? pages.length,
          is_pinned: Boolean(p.is_pinned),
          created_at: ts,
          updated_at: p.updated_at ?? ts,
        });
        if (p.tags) setPageTagNames(p.id, p.tags);
      }
    }
    if (seed.strategic_goals) {
      for (const g of seed.strategic_goals) {
        const ts = g.created_at ?? nowIso();
        strategicGoals.push({
          id: g.id,
          title: g.title,
          description: g.description ?? '',
          cadence: g.cadence,
          target_count: g.target_count,
          unit: g.unit ?? 'times',
          color: g.color ?? '#4F46E5',
          digest_per_week: g.digest_per_week ?? 3,
          last_digest_at: g.last_digest_at ?? null,
          is_archived: Boolean(g.is_archived),
          created_at: ts,
          updated_at: g.updated_at ?? ts,
        });
      }
    }
    if (seed.tasks) {
      for (const t of seed.tasks) {
        const ts = t.created_at ?? nowIso();
        const projectName = t.project_name ?? null;
        const dueAt = t.due_at ?? null;
        tasks.push({
          id: t.id,
          title: t.title,
          notes: t.notes ?? '',
          status: t.status ?? 'todo',
          priority: t.priority ?? 4,
          project_name: projectName,
          is_inbox: t.is_inbox ?? (!projectName && !dueAt),
          due_at: dueAt,
          reminder_at: t.reminder_at ?? null,
          reminder_sent_at: t.reminder_sent_at ?? null,
          due_soon_sent_at: t.due_soon_sent_at ?? null,
          completed_at: t.completed_at ?? null,
          strategic_goal_id: t.strategic_goal_id ?? null,
          sort_order: t.sort_order ?? tasks.length,
          created_at: ts,
          updated_at: t.updated_at ?? ts,
        });
        if (t.tags) setTaskTagNames(t.id, t.tags);
        if (t.subtasks) {
          for (const st of t.subtasks) subtasks.push(clone(st));
        }
      }
    }
    if (seed.strategic_checkins) {
      for (const c of seed.strategic_checkins) {
        strategicCheckins.push({
          id: c.id,
          goal_id: c.goal_id,
          delta: c.delta,
          note: c.note ?? '',
          source: c.source ?? 'manual',
          task_id: c.task_id ?? null,
          checked_in_at: c.checked_in_at,
        });
      }
    }
  }

  const SESSION_STORAGE_KEY = '__LUMINA_IPC_MOCK_STATE__';
  const shouldPersistSession = Boolean(runtimeOptions?.persistInSession);

  function getSessionStorageSafe(): Storage | null {
    if (!shouldPersistSession) return null;
    try {
      const g = globalThis as { sessionStorage?: Storage };
      return g.sessionStorage ?? null;
    } catch {
      return null;
    }
  }

  function saveSessionState(): void {
    const store = getSessionStorageSafe();
    if (!store) return;
    try {
      const snapshot = {
        idCounter,
        clockOverride,
        settings,
        notebooks,
        sections,
        pages,
        tags,
        pageTags,
        taskTags,
        tasks,
        subtasks,
        strategicGoals,
        strategicCheckins,
        apiKeys,
        localModels,
        llamaStatus,
        chatSessions,
        chatMessages,
        notificationLog,
        virtualFiles: Array.from(virtualFiles.entries()),
      };
      store.setItem(SESSION_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage quota errors
    }
  }

  function restoreSessionState(): boolean {
    const store = getSessionStorageSafe();
    if (!store) return false;
    try {
      const raw = store.getItem(SESSION_STORAGE_KEY);
      if (!raw) return false;
      const snap = JSON.parse(raw) as Record<string, unknown>;
      if (typeof snap.idCounter === 'number') idCounter = snap.idCounter;
      clockOverride = (snap.clockOverride as string | null) ?? null;
      if (snap.settings) settings = snap.settings as AppSettingsDto;
      if (Array.isArray(snap.notebooks)) notebooks = snap.notebooks as NotebookDto[];
      if (Array.isArray(snap.sections)) sections = snap.sections as SectionDto[];
      if (Array.isArray(snap.pages)) pages = snap.pages as InternalPage[];
      if (Array.isArray(snap.tags)) tags = snap.tags as TagDto[];
      if (Array.isArray(snap.pageTags)) pageTags = snap.pageTags as Array<{ page_id: string; tag_id: string }>;
      if (Array.isArray(snap.taskTags)) taskTags = snap.taskTags as Array<{ task_id: string; tag_id: string }>;
      if (Array.isArray(snap.tasks)) tasks = snap.tasks as InternalTask[];
      if (Array.isArray(snap.subtasks)) subtasks = snap.subtasks as SubtaskDto[];
      if (Array.isArray(snap.strategicGoals)) strategicGoals = snap.strategicGoals as InternalGoal[];
      if (Array.isArray(snap.strategicCheckins)) strategicCheckins = snap.strategicCheckins as InternalCheckin[];
      if (snap.apiKeys) apiKeys = snap.apiKeys as Record<string, string>;
      if (Array.isArray(snap.localModels)) localModels = snap.localModels as LocalModelDto[];
      if (snap.llamaStatus) llamaStatus = snap.llamaStatus as LlamaServerStatusDto;
      if (Array.isArray(snap.chatSessions)) chatSessions = snap.chatSessions as ChatSessionDto[];
      if (Array.isArray(snap.chatMessages)) chatMessages = snap.chatMessages as ChatMessageDto[];
      if (Array.isArray(snap.notificationLog)) notificationLog = snap.notificationLog as NotificationLogEntry[];
      if (Array.isArray(snap.virtualFiles)) {
        virtualFiles = new Map(snap.virtualFiles as Array<[string, number[]]>);
      }
      return true;
    } catch {
      return false;
    }
  }

  if (!restoreSessionState()) {
    resetState(initialSeed);
  }

  async function invoke<T = unknown>(
    cmd: string,
    rawArgs?: Record<string, unknown>,
  ): Promise<T> {
    const res = await dispatchInvoke<T>(cmd, rawArgs);
    if (!cmd.startsWith('plugin:event|')) {
      saveSessionState();
    }
    return res;
  }

  async function dispatchInvoke<T = unknown>(
    cmd: string,
    rawArgs?: Record<string, unknown>,
  ): Promise<T> {
    const args = unwrapArgs(rawArgs);

    // Tauri built-in event plugin commands
    if (cmd === 'plugin:event|listen') {
      const event = String(pick<string>(args, 'event') ?? '');
      const handler = pick<number>(args, 'handler');
      const target = pick<unknown>(args, 'target') ?? { kind: 'Any' };
      if (!event || typeof handler !== 'number') {
        throw makeErr('VALIDATION_ERROR', 'Invalid plugin:event|listen args');
      }
      const eventId = nextEventId;
      nextEventId += 1;
      const list = eventListeners.get(event) ?? [];
      list.push({ id: eventId, event, target, callbackId: handler });
      eventListeners.set(event, list);
      return eventId as T;
    }

    if (cmd === 'plugin:event|unlisten') {
      const event = String(pick<string>(args, 'event') ?? '');
      const eventId = pick<number>(args, 'eventId', 'event_id');
      const list = eventListeners.get(event);
      if (list && typeof eventId === 'number') {
        eventListeners.set(
          event,
          list.filter((l) => l.id !== eventId),
        );
      }
      return undefined as T;
    }

    if (cmd === 'plugin:event|emit') {
      const event = String(pick<string>(args, 'event') ?? '');
      const payload = pick<unknown>(args, 'payload');
      await emitTauriEvent(event, payload);
      return undefined as T;
    }

    if (cmd === 'plugin:event|emit_to') {
      const event = String(pick<string>(args, 'event') ?? '');
      const payload = pick<unknown>(args, 'payload');
      const target = pick<string>(args, 'target');
      await emitTauriEvent(event, payload, target);
      return undefined as T;
    }

    // Notes Commands
    if (cmd === 'list_notebooks') {
      return clone(
        [...notebooks].sort(
          (a, b) =>
            a.sort_order - b.sort_order ||
            a.created_at.localeCompare(b.created_at),
        ),
      ) as T;
    }

    if (cmd === 'create_notebook') {
      const title = String(pick<string>(args, 'title') ?? '').trim();
      if (!title) throw makeErr('VALIDATION_ERROR', 'Notebook title is required');
      const ts = nowIso();
      const nb: NotebookDto = {
        id: nextId('nb'),
        title,
        color: String(pick<string>(args, 'color') ?? '#4F46E5'),
        icon: String(pick<string>(args, 'icon') ?? 'book'),
        sort_order: notebooks.length,
        created_at: ts,
        updated_at: ts,
      };
      notebooks.push(nb);
      return clone(nb) as T;
    }

    if (cmd === 'update_notebook') {
      const id = pick<string>(args, 'id');
      const nb = notebooks.find((n) => n.id === id);
      if (!nb) throw makeErr('NOT_FOUND', `Notebook not found: ${String(id)}`);
      const title = pick<string>(args, 'title');
      if (title !== undefined) {
        if (!title.trim())
          throw makeErr('VALIDATION_ERROR', 'Notebook title cannot be empty');
        nb.title = title.trim();
      }
      const color = pick<string>(args, 'color');
      if (color !== undefined) nb.color = color;
      const icon = pick<string>(args, 'icon');
      if (icon !== undefined) nb.icon = icon;
      const sortOrder = pick<number>(args, 'sort_order', 'sortOrder');
      if (sortOrder !== undefined) nb.sort_order = sortOrder;
      nb.updated_at = nowIso();
      return clone(nb) as T;
    }

    if (cmd === 'delete_notebook') {
      const id = pick<string>(args, 'id');
      const idx = notebooks.findIndex((n) => n.id === id);
      if (idx === -1) throw makeErr('NOT_FOUND', `Notebook not found: ${String(id)}`);
      notebooks.splice(idx, 1);
      const removedSectionIds = new Set(
        sections.filter((s) => s.notebook_id === id).map((s) => s.id),
      );
      sections = sections.filter((s) => s.notebook_id !== id);
      const removedPageIds = new Set(
        pages.filter((p) => removedSectionIds.has(p.section_id)).map((p) => p.id),
      );
      pages = pages.filter((p) => !removedPageIds.has(p.id));
      pageTags = pageTags.filter((pt) => !removedPageIds.has(pt.page_id));
      return undefined as T;
    }

    if (cmd === 'list_sections') {
      const notebookId = pick<string>(args, 'notebook_id', 'notebookId');
      return clone(
        sections
          .filter((s) => s.notebook_id === notebookId)
          .sort(
            (a, b) =>
              a.sort_order - b.sort_order ||
              a.created_at.localeCompare(b.created_at),
          ),
      ) as T;
    }

    if (cmd === 'create_section') {
      const notebookId = pick<string>(args, 'notebook_id', 'notebookId');
      if (!notebooks.some((n) => n.id === notebookId)) {
        throw makeErr('NOT_FOUND', `Notebook not found: ${String(notebookId)}`);
      }
      const title = String(pick<string>(args, 'title') ?? '').trim();
      if (!title) throw makeErr('VALIDATION_ERROR', 'Section title is required');
      const ts = nowIso();
      const sec: SectionDto = {
        id: nextId('sec'),
        notebook_id: notebookId!,
        title,
        color: String(pick<string>(args, 'color') ?? '#22D3EE'),
        sort_order: sections.filter((s) => s.notebook_id === notebookId).length,
        created_at: ts,
        updated_at: ts,
      };
      sections.push(sec);
      return clone(sec) as T;
    }

    if (cmd === 'update_section') {
      const id = pick<string>(args, 'id');
      const sec = sections.find((s) => s.id === id);
      if (!sec) throw makeErr('NOT_FOUND', `Section not found: ${String(id)}`);
      const title = pick<string>(args, 'title');
      if (title !== undefined) {
        if (!title.trim())
          throw makeErr('VALIDATION_ERROR', 'Section title cannot be empty');
        sec.title = title.trim();
      }
      const color = pick<string>(args, 'color');
      if (color !== undefined) sec.color = color;
      const sortOrder = pick<number>(args, 'sort_order', 'sortOrder');
      if (sortOrder !== undefined) sec.sort_order = sortOrder;
      sec.updated_at = nowIso();
      return clone(sec) as T;
    }

    if (cmd === 'delete_section') {
      const id = pick<string>(args, 'id');
      const idx = sections.findIndex((s) => s.id === id);
      if (idx === -1) throw makeErr('NOT_FOUND', `Section not found: ${String(id)}`);
      sections.splice(idx, 1);
      const removedPageIds = new Set(
        pages.filter((p) => p.section_id === id).map((p) => p.id),
      );
      pages = pages.filter((p) => p.section_id !== id);
      pageTags = pageTags.filter((pt) => !removedPageIds.has(pt.page_id));
      return undefined as T;
    }

    if (cmd === 'list_pages') {
      const sectionId = pick<string>(args, 'section_id', 'sectionId');
      return pages
        .filter((p) => p.section_id === sectionId)
        .sort(
          (a, b) =>
            a.sort_order - b.sort_order ||
            a.created_at.localeCompare(b.created_at),
        )
        .map(toPageSummary) as T;
    }

    if (cmd === 'get_page') {
      const id = pick<string>(args, 'id', 'page_id', 'pageId');
      const page = pages.find((p) => p.id === id);
      if (!page) throw makeErr('NOT_FOUND', `Page not found: ${String(id)}`);
      return toPageDetail(page) as T;
    }

    if (cmd === 'create_page') {
      const sectionId = pick<string>(args, 'section_id', 'sectionId');
      if (!sections.some((s) => s.id === sectionId)) {
        throw makeErr('NOT_FOUND', `Section not found: ${String(sectionId)}`);
      }
      const parentPageId =
        pick<string | null>(args, 'parent_page_id', 'parentPageId') ?? null;
      if (parentPageId && !pages.some((p) => p.id === parentPageId)) {
        throw makeErr('NOT_FOUND', `Parent page not found: ${parentPageId}`);
      }
      const contentJson =
        pick<string>(args, 'content_json', 'contentJson') ??
        '{"type":"doc","content":[{"type":"paragraph"}]}';
      let plainText = pick<string>(args, 'plain_text', 'plainText');
      if (plainText === undefined) {
        try {
          plainText = extractPlainTextFromTipTap(JSON.parse(contentJson));
        } catch {
          plainText = '';
        }
      }
      const ts = nowIso();
      const page: InternalPage = {
        id: nextId('page'),
        section_id: sectionId!,
        parent_page_id: parentPageId,
        title: String(pick<string>(args, 'title') ?? 'Untitled Page'),
        content_json: contentJson,
        plain_text: plainText,
        sort_order: pages.filter((p) => p.section_id === sectionId).length,
        is_pinned: false,
        created_at: ts,
        updated_at: ts,
      };
      pages.push(page);
      return toPageDetail(page) as T;
    }

    if (cmd === 'update_page') {
      const id = pick<string>(args, 'id', 'page_id', 'pageId');
      const page = pages.find((p) => p.id === id);
      if (!page) throw makeErr('NOT_FOUND', `Page not found: ${String(id)}`);

      const parentPageId = pick<string | null>(
        args,
        'parent_page_id',
        'parentPageId',
      );
      if (parentPageId !== undefined) {
        if (parentPageId === page.id) {
          throw makeErr('VALIDATION_ERROR', 'A page cannot be its own parent');
        }
        if (parentPageId !== null) {
          let cursor: string | null = parentPageId;
          const seen = new Set<string>();
          while (cursor) {
            if (cursor === page.id) {
              throw makeErr(
                'VALIDATION_ERROR',
                'Cyclic parent_page_id hierarchy is not allowed',
              );
            }
            if (seen.has(cursor)) break;
            seen.add(cursor);
            const parent = pages.find((p) => p.id === cursor);
            if (!parent) {
              throw makeErr(
                'NOT_FOUND',
                `Parent page not found: ${parentPageId}`,
              );
            }
            cursor = parent.parent_page_id;
          }
        }
        page.parent_page_id = parentPageId;
      }

      const title = pick<string>(args, 'title');
      if (title !== undefined) page.title = title;

      const contentJson = pick<string>(args, 'content_json', 'contentJson');
      if (contentJson !== undefined) {
        page.content_json = contentJson;
        if (pick<string>(args, 'plain_text', 'plainText') === undefined) {
          try {
            page.plain_text = extractPlainTextFromTipTap(
              JSON.parse(contentJson),
            );
          } catch {
            // Keep existing plain_text on malformed json
          }
        }
      }

      const plainText = pick<string>(args, 'plain_text', 'plainText');
      if (plainText !== undefined) page.plain_text = plainText;

      const isPinned = pick<boolean>(args, 'is_pinned', 'isPinned');
      if (isPinned !== undefined) page.is_pinned = Boolean(isPinned);

      const sortOrder = pick<number>(args, 'sort_order', 'sortOrder');
      if (sortOrder !== undefined) page.sort_order = sortOrder;

      page.updated_at = nowIso();
      return toPageDetail(page) as T;
    }

    if (cmd === 'delete_page') {
      const id = pick<string>(args, 'id', 'page_id', 'pageId');
      if (!pages.some((p) => p.id === id)) {
        throw makeErr('NOT_FOUND', `Page not found: ${String(id)}`);
      }
      const toDelete = new Set<string>([id!]);
      let added = true;
      while (added) {
        added = false;
        for (const p of pages) {
          if (
            p.parent_page_id &&
            toDelete.has(p.parent_page_id) &&
            !toDelete.has(p.id)
          ) {
            toDelete.add(p.id);
            added = true;
          }
        }
      }
      pages = pages.filter((p) => !toDelete.has(p.id));
      pageTags = pageTags.filter((pt) => !toDelete.has(pt.page_id));
      return undefined as T;
    }

    if (cmd === 'set_page_tags') {
      const pageId = pick<string>(args, 'page_id', 'pageId');
      if (!pages.some((p) => p.id === pageId)) {
        throw makeErr('NOT_FOUND', `Page not found: ${String(pageId)}`);
      }
      const rawTags = pick<string[]>(args, 'tags') ?? [];
      return setPageTagNames(pageId!, rawTags) as T;
    }

    if (cmd === 'list_all_tags') {
      return clone(tags) as T;
    }

    if (cmd === 'search_notes') {
      return cmdSearchNotes(args) as T;
    }

    if (cmd === 'export_notes') {
      const scope = pick<string>(args, 'scope');
      const id = pick<string>(args, 'id');
      const format = pick<string>(args, 'format');
      const destPath = pick<string | null>(args, 'dest_path', 'destPath') ?? null;

      if (!scope || !['page', 'section', 'notebook'].includes(scope)) {
        throw makeErr('VALIDATION_ERROR', `Invalid export scope: ${String(scope)}`);
      }
      if (!format || !['json', 'markdown'].includes(format)) {
        throw makeErr('VALIDATION_ERROR', `Invalid export format: ${String(format)}`);
      }
      if (destPath !== null) {
        const exportFault = faultQueues.get('export')?.shift();
        if (exportFault || destPath.includes('\0') || destPath.startsWith('/invalid')) {
          throw makeErr(
            'IO_ERROR',
            exportFault?.message ?? `Cannot write export file: ${destPath}`,
          );
        }
      }

      let content = '';
      if (scope === 'page') {
        const page = pages.find((p) => p.id === id);
        if (!page) throw makeErr('NOT_FOUND', `Page not found: ${String(id)}`);
        const subpages: InternalPage[] = [];
        const visited = new Set<string>([page.id]);
        const collectDescendants = (parentId: string) => {
          const children = pages
            .filter((p) => p.parent_page_id === parentId && !visited.has(p.id))
            .sort(
              (a, b) =>
                a.sort_order - b.sort_order ||
                a.created_at.localeCompare(b.created_at),
            );
          for (const child of children) {
            visited.add(child.id);
            subpages.push(child);
            collectDescendants(child.id);
          }
        };
        collectDescendants(page.id);
        if (format === 'json') {
          content = JSON.stringify(
            {
              scope: 'page',
              page: toPageDetail(page),
              subpages: subpages.map(toPageDetail),
            },
            null,
            2,
          );
        } else {
          content = [page, ...subpages].map(renderPageMarkdown).join('\n\n---\n\n');
        }
      } else if (scope === 'section') {
        const sec = sections.find((s) => s.id === id);
        if (!sec) throw makeErr('NOT_FOUND', `Section not found: ${String(id)}`);
        const secPages = pages
          .filter((p) => p.section_id === sec.id)
          .sort((a, b) => a.sort_order - b.sort_order);
        if (format === 'json') {
          content = JSON.stringify(
            {
              scope: 'section',
              section: sec,
              pages: secPages.map(toPageDetail),
            },
            null,
            2,
          );
        } else {
          const header = `# Section: ${sec.title}`;
          const body = secPages.map(renderPageMarkdown).join('\n\n---\n\n');
          content = body ? `${header}\n\n${body}` : header;
        }
      } else {
        const nb = notebooks.find((n) => n.id === id);
        if (!nb) throw makeErr('NOT_FOUND', `Notebook not found: ${String(id)}`);
        const nbSections = sections
          .filter((s) => s.notebook_id === nb.id)
          .sort((a, b) => a.sort_order - b.sort_order);
        if (format === 'json') {
          content = JSON.stringify(
            {
              scope: 'notebook',
              notebook: nb,
              sections: nbSections.map((s) => ({
                ...s,
                pages: pages
                  .filter((p) => p.section_id === s.id)
                  .map(toPageDetail),
              })),
            },
            null,
            2,
          );
        } else {
          const parts = [`# Notebook: ${nb.title}`];
          for (const s of nbSections) {
            parts.push(`## ${s.title}`);
            const secPages = pages
              .filter((p) => p.section_id === s.id)
              .sort((a, b) => a.sort_order - b.sort_order);
            for (const p of secPages) {
              parts.push(renderPageMarkdown(p));
            }
          }
          content = parts.join('\n\n');
        }
      }

      return { content, saved_path: destPath } as T;
    }

    // Tactical & Strategic To-Do Commands
    if (cmd === 'list_tasks') {
      return cmdListTasks(args) as T;
    }

    if (cmd === 'create_task') {
      return cmdCreateTask(args) as T;
    }

    if (cmd === 'update_task') {
      return cmdUpdateTask(args) as T;
    }

    if (cmd === 'complete_task') {
      return cmdCompleteTask(args) as T;
    }

    if (cmd === 'delete_task') {
      const id = pick<string>(args, 'id', 'task_id', 'taskId');
      const idx = tasks.findIndex((t) => t.id === id);
      if (idx === -1) throw makeErr('NOT_FOUND', `Task not found: ${String(id)}`);
      tasks.splice(idx, 1);
      subtasks = subtasks.filter((s) => s.task_id !== id);
      taskTags = taskTags.filter((tt) => tt.task_id !== id);
      for (const c of strategicCheckins) {
        if (c.task_id === id) c.task_id = null;
      }
      return undefined as T;
    }

    if (cmd === 'create_subtask') {
      const taskId = pick<string>(args, 'task_id', 'taskId');
      if (!tasks.some((t) => t.id === taskId)) {
        throw makeErr('NOT_FOUND', `Task not found: ${String(taskId)}`);
      }
      const title = String(pick<string>(args, 'title') ?? '').trim();
      if (!title) throw makeErr('VALIDATION_ERROR', 'Subtask title is required');
      const sub: SubtaskDto = {
        id: nextId('sub'),
        task_id: taskId!,
        title,
        is_completed: false,
        sort_order: subtasks.filter((s) => s.task_id === taskId).length,
        created_at: nowIso(),
      };
      subtasks.push(sub);
      return clone(sub) as T;
    }

    if (cmd === 'toggle_subtask') {
      const id = pick<string>(args, 'id', 'subtask_id', 'subtaskId');
      const sub = subtasks.find((s) => s.id === id);
      if (!sub) throw makeErr('NOT_FOUND', `Subtask not found: ${String(id)}`);
      const isCompleted = pick<boolean>(args, 'is_completed', 'isCompleted');
      sub.is_completed =
        isCompleted !== undefined ? Boolean(isCompleted) : !sub.is_completed;
      return clone(sub) as T;
    }

    if (cmd === 'delete_subtask') {
      const id = pick<string>(args, 'id', 'subtask_id', 'subtaskId');
      const idx = subtasks.findIndex((s) => s.id === id);
      if (idx === -1) throw makeErr('NOT_FOUND', `Subtask not found: ${String(id)}`);
      subtasks.splice(idx, 1);
      return undefined as T;
    }

    if (cmd === 'list_strategic_goals') {
      const includeArchived =
        pick<boolean>(args, 'include_archived', 'includeArchived') ?? false;
      return strategicGoals
        .filter((g) => includeArchived || !g.is_archived)
        .map((g) => toGoalWithAnalytics(g)) as T;
    }

    if (cmd === 'create_strategic_goal') {
      return cmdCreateStrategicGoal(args) as T;
    }

    if (cmd === 'update_strategic_goal') {
      const id = pick<string>(args, 'id', 'goal_id', 'goalId');
      const goal = strategicGoals.find((g) => g.id === id);
      if (!goal) throw makeErr('NOT_FOUND', `Strategic goal not found: ${String(id)}`);

      const title = pick<string>(args, 'title');
      if (title !== undefined) {
        if (!title.trim())
          throw makeErr('VALIDATION_ERROR', 'Goal title cannot be empty');
        goal.title = title.trim();
      }
      const description = pick<string>(args, 'description');
      if (description !== undefined) goal.description = description;
      const cadence = pick<InternalGoal['cadence']>(args, 'cadence');
      if (cadence !== undefined) {
        if (!['weekly', 'monthly', 'quarterly', 'yearly'].includes(cadence)) {
          throw makeErr('VALIDATION_ERROR', `Invalid cadence: ${cadence}`);
        }
        goal.cadence = cadence;
      }
      const targetCount = pick<number>(args, 'target_count', 'targetCount');
      if (targetCount !== undefined) {
        if (targetCount <= 0)
          throw makeErr('VALIDATION_ERROR', 'target_count must be > 0');
        goal.target_count = Math.trunc(targetCount);
      }
      const unit = pick<string>(args, 'unit');
      if (unit !== undefined) goal.unit = unit;
      const color = pick<string>(args, 'color');
      if (color !== undefined) goal.color = color;
      const digestPerWeek = pick<number>(args, 'digest_per_week', 'digestPerWeek');
      if (digestPerWeek !== undefined) {
        if (digestPerWeek < 0 || digestPerWeek > 7) {
          throw makeErr('VALIDATION_ERROR', 'digest_per_week must be 0..7');
        }
        goal.digest_per_week = Math.trunc(digestPerWeek);
      }
      const isArchived = pick<boolean>(args, 'is_archived', 'isArchived');
      if (isArchived !== undefined) goal.is_archived = Boolean(isArchived);
      goal.updated_at = nowIso();
      return toGoalWithAnalytics(goal) as T;
    }

    if (cmd === 'delete_strategic_goal') {
      const id = pick<string>(args, 'id', 'goal_id', 'goalId');
      const idx = strategicGoals.findIndex((g) => g.id === id);
      if (idx === -1) throw makeErr('NOT_FOUND', `Strategic goal not found: ${String(id)}`);
      strategicGoals.splice(idx, 1);
      strategicCheckins = strategicCheckins.filter((c) => c.goal_id !== id);
      for (const t of tasks) {
        if (t.strategic_goal_id === id) t.strategic_goal_id = null;
      }
      return undefined as T;
    }

    if (cmd === 'add_strategic_checkin') {
      const goalId = pick<string>(args, 'goal_id', 'goalId');
      const goal = strategicGoals.find((g) => g.id === goalId);
      if (!goal) throw makeErr('NOT_FOUND', `Strategic goal not found: ${String(goalId)}`);
      const delta = Number(pick<number>(args, 'delta') ?? 1);
      if (!Number.isFinite(delta) || delta === 0) {
        throw makeErr('VALIDATION_ERROR', 'Check-in delta must be non-zero');
      }
      strategicCheckins.push({
        id: nextId('chk'),
        goal_id: goal.id,
        delta: Math.trunc(delta),
        note: String(pick<string>(args, 'note') ?? ''),
        source: 'manual',
        task_id: null,
        checked_in_at: nowIso(),
      });
      return toGoalWithAnalytics(goal) as T;
    }

    if (cmd === 'get_goal_analytics') {
      const goalId = pick<string>(args, 'goal_id', 'goalId');
      const periods = pick<number>(args, 'periods') ?? 8;
      const heatmapWeeks =
        pick<number>(args, 'heatmap_weeks', 'heatmapWeeks') ?? 12;
      return computeGoalAnalytics(goalId!, periods, heatmapWeeks) as T;
    }

    // Settings & Notification Commands
    if (cmd === 'get_settings') {
      return clone(settings) as T;
    }

    if (cmd === 'update_settings') {
      const theme = pick<AppSettingsDto['theme']>(args, 'theme');
      if (theme !== undefined) {
        if (theme !== 'dark' && theme !== 'light') {
          throw makeErr('VALIDATION_ERROR', `Invalid theme: ${String(theme)}`);
        }
        settings.theme = theme;
      }
      const enableLocal = pick<boolean>(
        args,
        'enable_local_models',
        'enableLocalModels',
      );
      if (enableLocal !== undefined) {
        settings.enable_local_models = Boolean(enableLocal);
      }
      const enableOnlyLocal = pick<boolean>(
        args,
        'enable_only_local_models',
        'enableOnlyLocalModels',
      );
      if (enableOnlyLocal !== undefined) {
        settings.enable_only_local_models = Boolean(enableOnlyLocal);
      }
      const dueSoon = pick<number>(args, 'due_soon_minutes', 'dueSoonMinutes');
      if (dueSoon !== undefined) {
        if (!Number.isFinite(dueSoon) || dueSoon < 0) {
          throw makeErr('VALIDATION_ERROR', 'due_soon_minutes must be >= 0');
        }
        settings.due_soon_minutes = Math.trunc(dueSoon);
      }
      const qEnabled = pick<boolean>(
        args,
        'quiet_hours_enabled',
        'quietHoursEnabled',
      );
      if (qEnabled !== undefined) {
        settings.quiet_hours_enabled = Boolean(qEnabled);
      }
      const qStart = pick<string>(args, 'quiet_hours_start', 'quietHoursStart');
      if (qStart !== undefined) {
        if (!validateHhMm(qStart)) {
          throw makeErr('VALIDATION_ERROR', `Invalid HH:MM time: ${qStart}`);
        }
        settings.quiet_hours_start = qStart;
      }
      const qEnd = pick<string>(args, 'quiet_hours_end', 'quietHoursEnd');
      if (qEnd !== undefined) {
        if (!validateHhMm(qEnd)) {
          throw makeErr('VALIDATION_ERROR', `Invalid HH:MM time: ${qEnd}`);
        }
        settings.quiet_hours_end = qEnd;
      }
      const port = pick<number>(args, 'llama_server_port', 'llamaServerPort');
      if (port !== undefined) {
        if (!Number.isInteger(port) || port < 1 || port > 65535) {
          throw makeErr('VALIDATION_ERROR', `Invalid port: ${String(port)}`);
        }
        settings.llama_server_port = port;
        if (!llamaStatus.running) {
          llamaStatus.port = port;
        }
      }
      return clone(settings) as T;
    }

    if (cmd === 'trigger_test_notification') {
      const title = String(pick<string>(args, 'title') ?? 'LuminaFlow');
      const body = String(pick<string>(args, 'body') ?? '');
      notificationLog.push({
        id: nextId('notif'),
        title,
        body,
        category: 'test',
        suppressed: false,
        sent_at: nowIso(),
        task_id: null,
        goal_id: null,
      });
      return undefined as T;
    }

    // AI Keyring & Local Model Commands
    if (cmd === 'get_provider_key_statuses') {
      return PROVIDERS.map((provider) => ({
        provider,
        configured: Boolean(apiKeys[provider]),
      })) as T;
    }

    if (cmd === 'set_provider_api_key') {
      const provider = pick<string>(args, 'provider') as ProviderName | undefined;
      if (!provider || !PROVIDERS.includes(provider)) {
        throw makeErr('VALIDATION_ERROR', `Unknown provider: ${String(provider)}`);
      }
      const apiKey = String(pick<string>(args, 'api_key', 'apiKey') ?? '').trim();
      if (!apiKey) {
        throw makeErr('VALIDATION_ERROR', 'API key cannot be empty');
      }
      apiKeys[provider] = apiKey;
      return undefined as T;
    }

    if (cmd === 'delete_provider_api_key') {
      const provider = pick<string>(args, 'provider') as ProviderName | undefined;
      if (!provider || !PROVIDERS.includes(provider)) {
        throw makeErr('VALIDATION_ERROR', `Unknown provider: ${String(provider)}`);
      }
      delete apiKeys[provider];
      return undefined as T;
    }

    if (cmd === 'list_local_models') {
      return clone(localModels) as T;
    }

    if (cmd === 'scan_local_models_dir') {
      for (const [vPath, bytes] of virtualFiles.entries()) {
        if (!vPath.toLowerCase().endsWith('.gguf')) continue;
        const hasMagic =
          bytes.length >= 4 &&
          bytes[0] === 0x47 &&
          bytes[1] === 0x47 &&
          bytes[2] === 0x55 &&
          bytes[3] === 0x46;
        if (!hasMagic) continue;
        if (!localModels.some((m) => normalizePathKey(m.file_path) === vPath)) {
          const baseName = vPath.split('/').pop() ?? 'model.gguf';
          localModels.push({
            id: nextId('model'),
            name: baseName.replace(/\.gguf$/i, ''),
            family: 'custom',
            file_path: vPath,
            size_bytes: bytes.length,
            capability_tag: 'fast',
            ctx_size: 8192,
            gpu_layers: 99,
            is_active: localModels.length === 0,
            created_at: nowIso(),
          });
        }
      }
      return clone(localModels) as T;
    }

    if (cmd === 'import_local_model') {
      const filePath = String(
        pick<string>(args, 'file_path', 'filePath') ?? '',
      ).trim();
      if (!filePath) {
        throw makeErr('VALIDATION_ERROR', 'file_path is required');
      }
      if (!filePath.toLowerCase().endsWith('.gguf')) {
        throw makeErr(
          'VALIDATION_ERROR',
          'Local model file must have .gguf extension and GGUF magic header',
        );
      }
      const normKey = normalizePathKey(filePath);
      const registeredBytes = virtualFiles.get(normKey);
      if (registeredBytes) {
        const isGguf =
          registeredBytes.length >= 4 &&
          registeredBytes[0] === 0x47 &&
          registeredBytes[1] === 0x47 &&
          registeredBytes[2] === 0x55 &&
          registeredBytes[3] === 0x46;
        if (!isGguf) {
          throw makeErr(
            'VALIDATION_ERROR',
            `Invalid GGUF file: missing 4-byte GGUF magic header in ${filePath}`,
          );
        }
      } else if (
        filePath.toLowerCase().includes('invalid') ||
        filePath.toLowerCase().includes('fake')
      ) {
        throw makeErr(
          'VALIDATION_ERROR',
          `Invalid GGUF file: missing 4-byte GGUF magic header in ${filePath}`,
        );
      }

      const capTag = (pick<string>(
        args,
        'capability_tag',
        'capabilityTag',
      ) ?? 'fast') as LocalModelDto['capability_tag'];
      const family = (pick<string>(args, 'family') ?? 'custom') as LocalModelDto['family'];
      const baseName = normKey.split('/').pop() ?? 'custom-model.gguf';
      const existing = localModels.find(
        (m) => normalizePathKey(m.file_path) === normKey,
      );
      if (existing) return clone(existing) as T;

      const isFirst = localModels.length === 0;
      const model: LocalModelDto = {
        id: nextId('model'),
        name: baseName.replace(/\.gguf$/i, ''),
        family,
        file_path: filePath,
        size_bytes: registeredBytes ? registeredBytes.length : 1024 * 1024,
        capability_tag: capTag,
        ctx_size: 8192,
        gpu_layers: 99,
        is_active: isFirst,
        created_at: nowIso(),
      };
      localModels.push(model);
      if (isFirst) {
        llamaStatus.active_model_id = model.id;
      }
      return clone(model) as T;
    }

    if (cmd === 'set_active_local_model') {
      const id = pick<string>(args, 'id', 'model_id', 'modelId');
      const target = localModels.find((m) => m.id === id);
      if (!target) {
        throw makeErr('NOT_FOUND', `Local model not found: ${String(id)}`);
      }
      for (const m of localModels) {
        m.is_active = m.id === target.id;
      }
      llamaStatus.active_model_id = target.id;
      return undefined as T;
    }

    if (cmd === 'delete_local_model') {
      const id = pick<string>(args, 'id', 'model_id', 'modelId');
      const idx = localModels.findIndex((m) => m.id === id);
      if (idx === -1) {
        throw makeErr('NOT_FOUND', `Local model not found: ${String(id)}`);
      }
      const wasActive = localModels[idx].id === llamaStatus.active_model_id;
      localModels.splice(idx, 1);
      if (wasActive) {
        llamaStatus.active_model_id = localModels[0]?.id ?? null;
        if (localModels[0]) localModels[0].is_active = true;
        if (!llamaStatus.active_model_id) llamaStatus.running = false;
      }
      return undefined as T;
    }

    if (cmd === 'get_llama_server_status') {
      return clone(llamaStatus) as T;
    }

    if (cmd === 'provision_llama_server') {
      const variant = pick<string>(args, 'variant') ?? 'cpu';
      const channel = pick<unknown>(args, 'channel', 'onEvent', 'on_event');
      const events: DownloadProgressEvent[] = [
        {
          stage: 'resolving',
          downloaded_bytes: 0,
          total_bytes: 1024,
          percentage: 10,
          message: `Resolving latest llama.cpp (${variant}) release...`,
        },
        {
          stage: 'downloading',
          downloaded_bytes: 512,
          total_bytes: 1024,
          percentage: 50,
          message: `Downloading llama-b4800-bin-win-${variant}-x64.zip...`,
        },
        {
          stage: 'extracting',
          downloaded_bytes: 1024,
          total_bytes: 1024,
          percentage: 85,
          message: 'Extracting llama-server.exe and companion DLLs...',
        },
        {
          stage: 'completed',
          downloaded_bytes: 1024,
          total_bytes: 1024,
          percentage: 100,
          message: 'llama-server.exe installed',
        },
      ];
      await deliverToChannel(channel, events);
      llamaStatus.binary_installed = true;
      llamaStatus.binary_path = '%APPDATA%\\LuminaFlow\\bin\\llama-server.exe';
      return clone(llamaStatus) as T;
    }

    if (cmd === 'start_llama_server') {
      if (!llamaStatus.binary_installed) {
        throw makeErr(
          'SIDECAR_NOT_INSTALLED',
          'llama-server.exe is not installed. Provision the sidecar first.',
        );
      }
      const requestedModelId = pick<string>(args, 'model_id', 'modelId');
      const targetModel =
        (requestedModelId
          ? localModels.find((m) => m.id === requestedModelId)
          : undefined) ??
        localModels.find((m) => m.id === llamaStatus.active_model_id) ??
        localModels.find((m) => m.is_active) ??
        localModels[0];
      if (!targetModel) {
        throw makeErr(
          'NO_LOCAL_MODEL',
          'No valid local GGUF model registered to start llama-server.',
        );
      }
      for (const m of localModels) m.is_active = m.id === targetModel.id;
      llamaStatus.active_model_id = targetModel.id;
      llamaStatus.running = true;
      llamaStatus.port = settings.llama_server_port;
      return clone(llamaStatus) as T;
    }

    if (cmd === 'stop_llama_server') {
      llamaStatus.running = false;
      return clone(llamaStatus) as T;
    }

    // Chat Sessions & AI Streaming Commands
    if (cmd === 'list_chat_sessions') {
      return clone(
        [...chatSessions].sort((a, b) =>
          b.updated_at.localeCompare(a.updated_at),
        ),
      ) as T;
    }

    if (cmd === 'create_chat_session') {
      const ts = nowIso();
      const session: ChatSessionDto = {
        id: nextId('chat'),
        title: String(pick<string>(args, 'title') ?? 'New Conversation'),
        context_type:
          pick<ChatSessionDto['context_type']>(
            args,
            'context_type',
            'contextType',
          ) ?? null,
        context_id:
          pick<string | null>(args, 'context_id', 'contextId') ?? null,
        created_at: ts,
        updated_at: ts,
      };
      chatSessions.push(session);
      return clone(session) as T;
    }

    if (cmd === 'get_chat_messages') {
      const sessionId = pick<string>(args, 'session_id', 'sessionId');
      if (!chatSessions.some((s) => s.id === sessionId)) {
        throw makeErr(
          'NOT_FOUND',
          `Chat session not found: ${String(sessionId)}`,
        );
      }
      return clone(
        chatMessages.filter((m) => m.session_id === sessionId),
      ) as T;
    }

    if (cmd === 'delete_chat_session') {
      const sessionId = pick<string>(args, 'session_id', 'sessionId');
      const idx = chatSessions.findIndex((s) => s.id === sessionId);
      if (idx === -1) {
        throw makeErr(
          'NOT_FOUND',
          `Chat session not found: ${String(sessionId)}`,
        );
      }
      chatSessions.splice(idx, 1);
      chatMessages = chatMessages.filter((m) => m.session_id !== sessionId);
      return undefined as T;
    }

    if (cmd === 'send_chat_message') {
      const sessionId = pick<string>(args, 'session_id', 'sessionId');
      const session = chatSessions.find((s) => s.id === sessionId);
      if (!session) {
        throw makeErr(
          'NOT_FOUND',
          `Chat session not found: ${String(sessionId)}`,
        );
      }
      const prompt = String(pick<string>(args, 'prompt') ?? '').trim();
      if (!prompt) {
        throw makeErr('VALIDATION_ERROR', 'Prompt cannot be empty');
      }
      const contextPayload = pick<string>(
        args,
        'context_payload',
        'contextPayload',
      );
      const channel = pick<unknown>(args, 'channel', 'onEvent', 'on_event');
      const intent = classifyIntent(prompt, contextPayload);

      const userMsg: ChatMessageDto = {
        id: nextId('msg'),
        session_id: session.id,
        role: 'user',
        content: prompt,
        provider: null,
        model: null,
        intent,
        is_local: false,
        tool_calls_json: null,
        tool_result_json: null,
        created_at: nowIso(),
      };
      chatMessages.push(userMsg);

      let route: { provider: string; model: string; is_local: boolean };
      try {
        route = selectRouteCandidate(intent);
      } catch (err) {
        const appErr = err as AppError;
        await deliverToChannel(channel, [
          {
            type: 'error',
            code: appErr.code ?? 'ROUTER_ERROR',
            message: appErr.message ?? 'AI routing failed',
          } satisfies AiStreamEvent,
        ]);
        throw appErr;
      }

      const streamEvents: AiStreamEvent[] = [
        {
          type: 'route_selected',
          provider: route.provider,
          model: route.model,
          intent,
          is_local: route.is_local,
        },
      ];

      const customResponse = nextAiResponseQueue.shift();
      const callsToRun: QueuedToolCall[] = [
        ...(queuedToolCalls.splice(0, queuedToolCalls.length)),
        ...(customResponse?.toolCalls ?? []),
      ];

      const executedCalls: Array<{
        name: string;
        arguments: Record<string, unknown>;
        result: unknown;
        is_error: boolean;
      }> = [];

      for (let i = 0; i < callsToRun.length; i += 1) {
        const tc = callsToRun[i];
        const callId = `call_${i + 1}`;
        streamEvents.push({
          type: 'tool_call',
          tool_name: tc.name,
          arguments: tc.arguments,
          call_id: callId,
        });
        const execRes = executeAgentTool(tc.name, tc.arguments);
        streamEvents.push({
          type: 'tool_result',
          tool_name: tc.name,
          result: execRes.result,
          is_error: execRes.is_error,
          call_id: callId,
        });
        executedCalls.push({
          name: tc.name,
          arguments: tc.arguments,
          result: execRes.result,
          is_error: execRes.is_error,
        });
      }

      const chunks =
        customResponse?.chunks ??
        (customResponse?.text
          ? [customResponse.text]
          : [
              `[${route.provider}/${route.model}] `,
              executedCalls.length > 0
                ? `Completed ${executedCalls.map((c) => c.name).join(', ')} for: ${prompt}`
                : `Response (${intent}): ${prompt}`,
            ]);

      for (const delta of chunks) {
        streamEvents.push({ type: 'text_delta', delta });
      }
      const fullText = chunks.join('');
      const assistantMsgId = nextId('msg');
      streamEvents.push({
        type: 'done',
        message_id: assistantMsgId,
        full_text: fullText,
      });

      await deliverToChannel(channel, streamEvents);

      const assistantMsg: ChatMessageDto = {
        id: assistantMsgId,
        session_id: session.id,
        role: 'assistant',
        content: fullText,
        provider: route.provider,
        model: route.model,
        intent,
        is_local: route.is_local,
        tool_calls_json:
          executedCalls.length > 0 ? JSON.stringify(executedCalls) : null,
        tool_result_json:
          executedCalls.length > 0
            ? JSON.stringify(executedCalls.map((c) => c.result))
            : null,
        created_at: nowIso(),
      };
      chatMessages.push(assistantMsg);
      session.updated_at = assistantMsg.created_at;

      return clone(assistantMsg) as T;
    }

    if (cmd === 'run_inline_ai_action') {
      const action = pick<InlineAiResultDto['action']>(args, 'action');
      if (
        !action ||
        !['rewrite', 'summarize', 'extract_todos'].includes(action)
      ) {
        throw makeErr(
          'VALIDATION_ERROR',
          `Invalid inline AI action: ${String(action)}`,
        );
      }
      const text = String(pick<string>(args, 'text') ?? '').trim();
      if (!text) {
        throw makeErr('VALIDATION_ERROR', 'Selected text cannot be empty');
      }
      const channel = pick<unknown>(args, 'channel', 'onEvent', 'on_event');
      const intent = classifyIntent(`${action}: ${text}`);

      let route: { provider: string; model: string; is_local: boolean };
      try {
        route = selectRouteCandidate(intent);
      } catch (err) {
        const appErr = err as AppError;
        await deliverToChannel(channel, [
          {
            type: 'error',
            code: appErr.code ?? 'ROUTER_ERROR',
            message: appErr.message ?? 'Inline AI routing failed',
          } satisfies AiStreamEvent,
        ]);
        throw appErr;
      }

      const createdTasks: TaskDto[] = [];
      let outputText = '';
      if (action === 'rewrite') {
        outputText = `Rewritten: ${text}`;
      } else if (action === 'summarize') {
        outputText = `Summary: ${text.slice(0, 140)}`;
      } else {
        const lines = text
          .split(/\r?\n|;/)
          .map((l) => l.replace(/^[-*]\s*(\[[ xX]\]\s*)?/, '').trim())
          .filter(Boolean);
        for (const item of lines) {
          createdTasks.push(cmdCreateTask({ title: item }));
        }
        outputText = `Extracted ${createdTasks.length} to-do(s): ${createdTasks.map((t) => t.title).join(', ')}`;
      }

      const inlineId = nextId('inline');
      await deliverToChannel(channel, [
        {
          type: 'route_selected',
          provider: route.provider,
          model: route.model,
          intent,
          is_local: route.is_local,
        },
        { type: 'text_delta', delta: outputText },
        { type: 'done', message_id: inlineId, full_text: outputText },
      ] satisfies AiStreamEvent[]);

      return {
        action,
        output_text: outputText,
        provider: route.provider,
        model: route.model,
        intent,
        is_local: route.is_local,
        created_tasks: createdTasks,
      } as T;
    }

    throw makeErr('UNKNOWN_COMMAND', `Unknown Tauri IPC command: ${cmd}`);
  }

  function runSchedulerTick(): NotificationLogEntry[] {
    const curMs = nowMs();
    const curIso = formatIsoSec(curMs);
    const suppressed = isQuietHours(settings, curMs);
    const emitted: NotificationLogEntry[] = [];

    for (const task of tasks) {
      if (task.status === 'done') continue;

      if (task.reminder_at && !task.reminder_sent_at) {
        const remMs = Date.parse(task.reminder_at);
        if (!Number.isNaN(remMs) && remMs <= curMs) {
          task.reminder_sent_at = curIso;
          const entry: NotificationLogEntry = {
            id: nextId('notif'),
            title: `Reminder: ${task.title}`,
            body: `Scheduled reminder for ${task.reminder_at}`,
            category: 'reminder',
            suppressed,
            sent_at: curIso,
            task_id: task.id,
            goal_id: task.strategic_goal_id,
          };
          notificationLog.push(entry);
          emitted.push(entry);
        }
      }

      if (task.due_at && !task.due_soon_sent_at) {
        const dueMs = Date.parse(task.due_at);
        const windowStartMs = dueMs - settings.due_soon_minutes * 60_000;
        if (!Number.isNaN(dueMs) && curMs >= windowStartMs && curMs <= dueMs) {
          task.due_soon_sent_at = curIso;
          const entry: NotificationLogEntry = {
            id: nextId('notif'),
            title: `Due Soon: ${task.title}`,
            body: `Due at ${task.due_at}`,
            category: 'due_soon',
            suppressed,
            sent_at: curIso,
            task_id: task.id,
            goal_id: task.strategic_goal_id,
          };
          notificationLog.push(entry);
          emitted.push(entry);
        }
      }
    }

    for (const goal of strategicGoals) {
      if (goal.is_archived || goal.digest_per_week <= 0) continue;
      const intervalMs = (7 / goal.digest_per_week) * 86_400_000;
      const lastMs = goal.last_digest_at
        ? Date.parse(goal.last_digest_at)
        : 0;
      if (!goal.last_digest_at || curMs - lastMs >= intervalMs) {
        goal.last_digest_at = curIso;
        const analytics = computeGoalAnalytics(goal.id);
        const entry: NotificationLogEntry = {
          id: nextId('notif'),
          title: `Goal Pace Digest: ${goal.title}`,
          body: `${analytics.pace.status} (${analytics.pace.actual}/${analytics.pace.target} ${goal.unit})`,
          category: 'pace_digest',
          suppressed,
          sent_at: curIso,
          task_id: null,
          goal_id: goal.id,
        };
        notificationLog.push(entry);
        emitted.push(entry);
      }
    }

    return clone(emitted);
  }

  const tauriInternals: TauriInternalsLike = {
    invoke,
    transformCallback,
    unregisterCallback,
    runCallback,
    callbacks: callbacksMap,
    convertFileSrc: (filePath: string, protocol = 'asset') =>
      `https://${protocol}.localhost/${encodeURIComponent(filePath)}`,
    metadata: {
      currentWindow: { label: 'main' },
      currentWebview: { label: 'main', windowLabel: 'main' },
    },
  };

  const eventPluginInternals = {
    unregisterListener: (event: string, eventId: number) => {
      const list = eventListeners.get(event);
      if (list) {
        eventListeners.set(
          event,
          list.filter((l) => l.id !== eventId),
        );
      }
    },
  };

  const bridge: LuminaTestBridge = {
    reset: (seed?: Partial<TauriMockSeed>) => {
      resetState(seed);
      const store = getSessionStorageSafe();
      if (store) {
        try {
          store.removeItem(SESSION_STORAGE_KEY);
        } catch {
          // ignore
        }
      }
      if (seed) saveSessionState();
    },
    seed: (patch: Partial<TauriMockSeed>) => {
      applySeedPatch(patch);
      saveSessionState();
    },
    getState: () =>
      clone({
        clock: nowIso(),
        settings,
        notebooks,
        sections,
        pages: pages.map(toPageDetail),
        tags,
        tasks: tasks.map(toTaskDto),
        strategic_goals: strategicGoals.map((g) => toGoalWithAnalytics(g)),
        strategic_checkins: strategicCheckins,
        local_models: localModels,
        llama_server: llamaStatus,
        chat_sessions: chatSessions,
        chat_messages: chatMessages,
        notification_log: notificationLog,
        api_key_providers: Object.keys(apiKeys),
      }),
    setClock: (iso: string | null) => {
      clockOverride = iso;
      saveSessionState();
      return nowIso();
    },
    getClock: () => nowIso(),
    runSchedulerTick,
    getNotificationLog: () => clone(notificationLog),
    clearNotificationLog: () => {
      notificationLog = [];
    },
    emitTrayQuickAdd: () => emitTauriEvent('tray://quick-add-task', null),
    emitEvent: (eventName: string, payload?: unknown) =>
      emitTauriEvent(eventName, payload),
    injectFault: (target: string, fault: MockFaultInjection) => {
      const list = faultQueues.get(target) ?? [];
      list.push(fault);
      faultQueues.set(target, list);
    },
    clearFaults: () => {
      faultQueues.clear();
    },
    queueToolCall: (name: string, args: Record<string, unknown>) => {
      queuedToolCalls.push({ name, arguments: args });
    },
    setNextAiResponse: (cfg: NextAiResponseConfig) => {
      nextAiResponseQueue.push(cfg);
    },
    registerVirtualFile: (
      filePath: string,
      bytes: number[] | Uint8Array | string,
    ) => {
      const norm = normalizePathKey(filePath);
      if (typeof bytes === 'string') {
        const arr: number[] = [];
        for (let i = 0; i < bytes.length; i += 1) {
          arr.push(bytes.charCodeAt(i) & 0xff);
        }
        virtualFiles.set(norm, arr);
      } else {
        virtualFiles.set(norm, Array.from(bytes));
      }
    },
    getCircuitBreakerState: (provider: string) => {
      const state = evaluateBreaker(provider);
      const rec = getOrCreateBreaker(provider);
      return {
        provider,
        state,
        consecutive_failures: rec.consecutive_failures,
        cooldown_secs: rec.cooldown_secs,
        opened_at_ms: rec.opened_at_ms,
      };
    },
  };

  return {
    tauriInternals,
    eventPluginInternals,
    bridge,
    invoke,
  };
}

export function buildTauriInitScript(seed?: Partial<TauriMockSeed>): string {
  const serializedSeed = JSON.stringify(seed ?? null);
  return `(function () {
  if (typeof window.__TAURI_INTERNALS__ !== "undefined") return;
  if (typeof __name === "undefined") {
    var __name = function (target) { return target; };
  }
  var __createRuntime = ${createTauriIpcMockRuntime.toString()};
  var runtime = __createRuntime(${serializedSeed}, { persistInSession: true });
  window.__TAURI_INTERNALS__ = runtime.tauriInternals;
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = runtime.eventPluginInternals;
  window.__LUMINA_TEST_BRIDGE__ = runtime.bridge;
  window.isTauri = true;
})();`;
}

export const TAURI_IPC_MOCK_INIT_SCRIPT = buildTauriInitScript();
