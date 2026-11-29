import type {
  CreateTaskInput,
  ProjectSummaryDto,
  StrategicGoalDto,
  SubtaskDto,
  TaskDto,
  TaskView,
  UpdateTaskInput,
} from './types';

let seq = 1;
const nextId = (prefix: string) => `${prefix}-${Date.now()}-${seq++}`;
const nowIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

interface FallbackTaskRecord extends TaskDto {
  deleted_at?: string | null;
}

let tasksStore: FallbackTaskRecord[] = [];

let goalsStore: StrategicGoalDto[] = [];

export function resetFallbackTodos(): void {
  tasksStore = [];
  goalsStore = [];
}

export function fallbackListTasks(
  view: TaskView = 'all',
  projectName?: string,
  includeCompleted = true,
): TaskDto[] {
  const todayEnd = `${new Date().toISOString().slice(0, 10)}T23:59:59Z`;
  return tasksStore
    .filter((t) => {
      if (view === 'trash') return Boolean(t.deleted_at);
      if (t.deleted_at) return false;
      if (!includeCompleted && view !== 'logbook' && t.status === 'done') {
        return false;
      }
      if (view === 'inbox') return t.is_inbox;
      if (view === 'today') return t.due_at !== null && t.due_at <= todayEnd;
      if (view === 'upcoming') return t.due_at !== null;
      if (view === 'project') {
        return projectName ? t.project_name === projectName : t.project_name !== null;
      }
      if (view === 'logbook') return t.status === 'done';
      return true;
    })
    .sort((a, b) => {
      if (view === 'logbook') {
        return (b.completed_at ?? b.updated_at).localeCompare(
          a.completed_at ?? a.updated_at,
        );
      }
      if (view === 'trash') {
        return (b.deleted_at ?? '').localeCompare(a.deleted_at ?? '');
      }
      return 0;
    })
    .map((t) => ({ ...t, subtasks: [...t.subtasks], tags: [...t.tags] }));
}

export function fallbackCreateTask(input: CreateTaskInput): TaskDto {
  const now = nowIso();
  const project = input.project_name?.trim() || null;
  const status = input.status ?? 'todo';
  const created: TaskDto = {
    id: nextId('task'),
    title: input.title.trim(),
    notes: input.notes ?? '',
    status,
    priority: input.priority ?? 4,
    project_name: project,
    is_inbox: input.is_inbox ?? project === null,
    due_at: input.due_at ?? null,
    reminder_at: input.reminder_at ?? null,
    reminder_sent_at: null,
    due_soon_sent_at: null,
    completed_at: status === 'done' ? now : null,
    strategic_goal_id: input.strategic_goal_id ?? null,
    sort_order: input.sort_order ?? tasksStore.length,
    created_at: now,
    updated_at: now,
    subtasks: [],
    tags: input.tags ?? [],
  };
  tasksStore = [created, ...tasksStore];
  return { ...created };
}

export function fallbackUpdateTask(id: string, input: UpdateTaskInput): TaskDto {
  const idx = tasksStore.findIndex((t) => t.id === id);
  if (idx === -1) throw new Error(`Task '${id}' not found`);
  const existing = tasksStore[idx];
  const now = nowIso();

  const project_name =
    input.project_name !== undefined
      ? input.project_name?.trim() || null
      : existing.project_name;
  const is_inbox =
    input.is_inbox !== undefined
      ? input.is_inbox
      : input.project_name !== undefined
        ? project_name === null
        : existing.is_inbox;
  const status = input.status ?? existing.status;

  const updated: TaskDto = {
    ...existing,
    title: input.title !== undefined ? input.title.trim() : existing.title,
    notes: input.notes ?? existing.notes,
    status,
    priority: input.priority ?? existing.priority,
    project_name,
    is_inbox,
    due_at: input.due_at !== undefined ? input.due_at : existing.due_at,
    reminder_at: input.reminder_at !== undefined ? input.reminder_at : existing.reminder_at,
    strategic_goal_id:
      input.strategic_goal_id !== undefined
        ? input.strategic_goal_id
        : existing.strategic_goal_id,
    sort_order: input.sort_order ?? existing.sort_order,
    completed_at:
      status === 'done' && existing.status !== 'done'
        ? now
        : status !== 'done'
          ? null
          : existing.completed_at,
    updated_at: now,
  };
  tasksStore[idx] = updated;
  return { ...updated, subtasks: [...updated.subtasks], tags: [...updated.tags] };
}

export function fallbackDeleteTask(id: string): void {
  const now = nowIso();
  tasksStore = tasksStore.map((t) => (t.id === id ? { ...t, deleted_at: now } : t));
}

export function fallbackRestoreTask(id: string): TaskDto {
  const idx = tasksStore.findIndex((t) => t.id === id && t.deleted_at);
  if (idx === -1) throw new Error(`Deleted task '${id}' not found`);
  const restored = { ...tasksStore[idx], deleted_at: null };
  tasksStore[idx] = restored;
  return { ...restored, subtasks: [...restored.subtasks], tags: [...restored.tags] };
}

export function fallbackPermanentDeleteTask(id: string): void {
  tasksStore = tasksStore.filter((t) => t.id !== id);
}

export function fallbackEmptyTaskTrash(): void {
  tasksStore = tasksStore.filter((t) => !t.deleted_at);
}

export function fallbackListProjects(): ProjectSummaryDto[] {
  const map = new Map<string, { active: number; total: number }>();
  for (const t of tasksStore) {
    if (t.deleted_at || !t.project_name) continue;
    const entry = map.get(t.project_name) ?? { active: 0, total: 0 };
    entry.total += 1;
    if (t.status !== 'done') entry.active += 1;
    map.set(t.project_name, entry);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, counts]) => ({
      name,
      active_count: counts.active,
      total_count: counts.total,
    }));
}

export function fallbackAddSubtask(taskId: string, title: string): SubtaskDto {
  const task = tasksStore.find((t) => t.id === taskId);
  if (!task) throw new Error(`Task '${taskId}' not found`);
  const sub: SubtaskDto = {
    id: nextId('sub'),
    task_id: taskId,
    title: title.trim(),
    is_completed: false,
    sort_order: task.subtasks.length,
    created_at: nowIso(),
  };
  task.subtasks.push(sub);
  return { ...sub };
}

export function fallbackToggleSubtask(subtaskId: string, isCompleted: boolean): SubtaskDto {
  for (const task of tasksStore) {
    const sub = task.subtasks.find((s) => s.id === subtaskId);
    if (sub) {
      sub.is_completed = isCompleted;
      return { ...sub };
    }
  }
  throw new Error(`Subtask '${subtaskId}' not found`);
}

export function fallbackDeleteSubtask(subtaskId: string): void {
  for (const task of tasksStore) {
    task.subtasks = task.subtasks.filter((s) => s.id !== subtaskId);
  }
}

export function fallbackSetTaskTags(taskId: string, tagNames: string[]): string[] {
  const task = tasksStore.find((t) => t.id === taskId);
  if (!task) throw new Error(`Task '${taskId}' not found`);
  task.tags = Array.from(new Set(tagNames.map((t) => t.trim()).filter(Boolean)));
  return [...task.tags];
}

export function fallbackListStrategicGoals(includeArchived = false): StrategicGoalDto[] {
  return goalsStore
    .filter((g) => (includeArchived ? true : !g.is_archived))
    .map((g) => ({ ...g }));
}
