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

let tasksStore: TaskDto[] = [
  {
    id: 'task-seed-1',
    title: 'Review LuminaFlow architecture & milestones',
    notes: 'Check Tactical & Strategic To-Do integration.',
    status: 'todo',
    priority: 1,
    project_name: 'LuminaFlow',
    is_inbox: false,
    due_at: nowIso(),
    reminder_at: null,
    reminder_sent_at: null,
    due_soon_sent_at: null,
    completed_at: null,
    strategic_goal_id: null,
    sort_order: 0,
    created_at: nowIso(),
    updated_at: nowIso(),
    subtasks: [
      {
        id: 'sub-seed-1',
        task_id: 'task-seed-1',
        title: 'Verify Smart Views & Kanban',
        is_completed: false,
        sort_order: 0,
        created_at: nowIso(),
      },
    ],
    tags: ['planning'],
  },
  {
    id: 'task-seed-2',
    title: 'Capture quick ideas in Inbox',
    notes: '',
    status: 'todo',
    priority: 3,
    project_name: null,
    is_inbox: true,
    due_at: null,
    reminder_at: null,
    reminder_sent_at: null,
    due_soon_sent_at: null,
    completed_at: null,
    strategic_goal_id: null,
    sort_order: 1,
    created_at: nowIso(),
    updated_at: nowIso(),
    subtasks: [],
    tags: [],
  },
];

let goalsStore: StrategicGoalDto[] = [
  {
    id: 'goal-seed-1',
    title: 'Finish 3 LeetCode problems/week',
    description: 'Stay sharp on algorithms and data structures.',
    cadence: 'weekly',
    target_count: 3,
    unit: 'problems',
    color: '#4F46E5',
    digest_per_week: 3,
    last_digest_at: null,
    is_archived: false,
    created_at: nowIso(),
    updated_at: nowIso(),
    current_period_count: 1,
    pace_status: 'on_track',
  },
];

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
    .filter((t) => (includeCompleted ? true : t.status !== 'done'))
    .filter((t) => {
      if (view === 'inbox') return t.is_inbox;
      if (view === 'today') return t.due_at !== null && t.due_at <= todayEnd;
      if (view === 'upcoming') return t.due_at !== null;
      if (view === 'project') {
        return projectName ? t.project_name === projectName : t.project_name !== null;
      }
      return true;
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
  tasksStore = tasksStore.filter((t) => t.id !== id);
}

export function fallbackListProjects(): ProjectSummaryDto[] {
  const map = new Map<string, { active: number; total: number }>();
  for (const t of tasksStore) {
    if (!t.project_name) continue;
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
