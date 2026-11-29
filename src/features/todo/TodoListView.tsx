import { useState } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Plus,
  RotateCcw,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import type { StrategicGoalDto, TaskDto, TaskPriority, TaskStatus } from '../../lib/types';
import { useTodoStore } from '../../stores/useTodoStore';

const PRIORITY_STYLES: Record<TaskPriority, string> = {
  1: 'text-rose-400 border-rose-400/40 bg-rose-500/10',
  2: 'text-amber-400 border-amber-400/40 bg-amber-500/10',
  3: 'text-sky-400 border-sky-400/40 bg-sky-500/10',
  4: 'text-ink-muted border-subtle bg-elevated',
};

interface TodoListViewProps {
  tasks: TaskDto[];
  strategicGoals: StrategicGoalDto[];
}

export function TodoListView({ tasks, strategicGoals }: TodoListViewProps) {
  const activeView = useTodoStore((s) => s.activeView);
  const expandedTaskId = useTodoStore((s) => s.expandedTaskId);
  const setExpandedTaskId = useTodoStore((s) => s.setExpandedTaskId);
  const toggleTaskDone = useTodoStore((s) => s.toggleTaskDone);
  const patchTask = useTodoStore((s) => s.patchTask);
  const requestDeleteConfirmation = useTodoStore((s) => s.requestDeleteConfirmation);
  const restoreDeletedTask = useTodoStore((s) => s.restoreDeletedTask);
  const createSubtask = useTodoStore((s) => s.createSubtask);
  const flipSubtask = useTodoStore((s) => s.flipSubtask);
  const removeSubtask = useTodoStore((s) => s.removeSubtask);
  const updateTags = useTodoStore((s) => s.updateTags);

  const [subtaskDraft, setSubtaskDraft] = useState('');
  const [tagDraft, setTagDraft] = useState('');

  if (tasks.length === 0) {
    const emptyTitle =
      activeView === 'logbook'
        ? 'Logbook is empty'
        : activeView === 'trash'
          ? 'Trash is empty'
          : 'No tasks in this view';
    const emptyHint =
      activeView === 'logbook'
        ? 'Completed tasks appear here so you can review or restore them anytime.'
        : activeView === 'trash'
          ? 'Deleted tasks are kept here until you restore or permanently delete them.'
          : 'Use the quick-add bar above to capture a tactical task.';
    return (
      <div
        data-testid="todo-empty-state"
        className="rounded-xl border border-subtle bg-surface p-10 text-center space-y-1.5"
      >
        <p className="text-sm font-medium text-ink">{emptyTitle}</p>
        <p className="text-xs text-ink-secondary">{emptyHint}</p>
      </div>
    );
  }

  const todayStr = new Date().toISOString().slice(0, 10);

  return (
    <div data-testid="todo-list-view" className="space-y-2">
      {tasks.map((task) => {
        const isExpanded = expandedTaskId === task.id;
        const isDone = task.status === 'done';
        const isTrash = activeView === 'trash';
        const isOverdue =
          !isDone && !isTrash && task.due_at !== null && task.due_at.slice(0, 10) < todayStr;
        const linkedGoal = strategicGoals.find((g) => g.id === task.strategic_goal_id);
        const completedSubtasks = task.subtasks.filter((s) => s.is_completed).length;

        return (
          <div
            key={task.id}
            data-testid={`task-row-${task.id}`}
            className="rounded-xl border border-subtle bg-surface transition-colors hover:border-strong"
          >
            {/* Compact Things 3-style Row */}
            <div className="px-3.5 py-2.5 flex items-center gap-3">
              {!isTrash && (
                <button
                  type="button"
                  aria-label={isDone ? 'Mark task incomplete' : 'Mark task complete'}
                  onClick={() => void toggleTaskDone(task)}
                  className={`h-4 w-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                    isDone
                      ? 'bg-prism-cyan border-prism-cyan text-canvas'
                      : 'border-strong hover:border-prism-cyan'
                  }`}
                >
                  {isDone && <Check size={11} strokeWidth={2.5} />}
                </button>
              )}

              <button
                type="button"
                onClick={() => setExpandedTaskId(isExpanded ? null : task.id)}
                className="flex-1 min-w-0 text-left flex items-center gap-2"
              >
                <span
                  className={`text-sm truncate ${
                    isDone ? 'line-through text-ink-muted' : 'text-ink font-medium'
                  }`}
                >
                  {task.title}
                </span>

                {task.subtasks.length > 0 && (
                  <span className="text-[11px] text-ink-muted shrink-0">
                    {completedSubtasks}/{task.subtasks.length}
                  </span>
                )}
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                {linkedGoal && (
                  <span
                    title={`Linked to ${linkedGoal.title}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border border-prism-indigo/40 bg-prism-indigo/10 text-prism-cyan"
                  >
                    <Target size={10} strokeWidth={1.5} />
                    <span className="max-w-[100px] truncate">{linkedGoal.title}</span>
                  </span>
                )}

                {task.project_name && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] bg-elevated border border-subtle text-ink-secondary">
                    {task.project_name}
                  </span>
                )}

                {task.due_at && (
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] ${
                      isOverdue ? 'text-rose-400 font-medium' : 'text-ink-secondary'
                    }`}
                  >
                    <Calendar size={11} strokeWidth={1.5} />
                    {task.due_at.slice(0, 10)}
                    {isOverdue && ' (Overdue)'}
                  </span>
                )}

                {activeView === 'logbook' && task.completed_at && (
                  <span className="text-[11px] text-ink-muted">
                    Done {task.completed_at.slice(0, 10)}
                  </span>
                )}

                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                    PRIORITY_STYLES[task.priority]
                  }`}
                >
                  P{task.priority}
                </span>

                {isTrash ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      data-testid={`restore-task-${task.id}`}
                      onClick={() => void restoreDeletedTask(task.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-strong bg-canvas px-2 py-1 text-[11px] font-medium text-ink hover:border-prism-cyan"
                    >
                      <RotateCcw size={11} />
                      Restore
                    </button>
                    <button
                      type="button"
                      data-testid={`perm-delete-task-${task.id}`}
                      onClick={() =>
                        requestDeleteConfirmation({
                          id: task.id,
                          title: task.title,
                          permanent: true,
                        })
                      }
                      className="p-1 text-ink-muted hover:text-rose-400"
                      title="Delete Permanently"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    aria-label="Expand task details"
                    onClick={() => setExpandedTaskId(isExpanded ? null : task.id)}
                    className="p-1 text-ink-muted hover:text-ink"
                  >
                    {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </button>
                )}
              </div>
            </div>

            {/* Expanded Inline Card */}
            {isExpanded && (
              <div
                data-testid={`task-expanded-${task.id}`}
                className="px-4 pb-4 pt-2 border-t border-subtle space-y-3 bg-canvas/40 rounded-b-xl"
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <input
                    type="text"
                    defaultValue={task.title}
                    onBlur={(e) => {
                      const next = e.target.value.trim();
                      if (next && next !== task.title) {
                        void patchTask(task.id, { title: next });
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-surface border border-subtle text-sm text-ink focus:outline-none focus:border-prism-cyan"
                  />

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <select
                      aria-label="Task status"
                      value={task.status}
                      onChange={(e) =>
                        void patchTask(task.id, { status: e.target.value as TaskStatus })
                      }
                      className="px-2 py-1.5 rounded-lg bg-surface border border-subtle text-ink"
                    >
                      <option value="todo">To Do</option>
                      <option value="in_progress">In Progress</option>
                      <option value="done">Done</option>
                    </select>

                    <select
                      aria-label="Task priority"
                      value={task.priority}
                      onChange={(e) =>
                        void patchTask(task.id, {
                          priority: Number(e.target.value) as TaskPriority,
                        })
                      }
                      className="px-2 py-1.5 rounded-lg bg-surface border border-subtle text-ink"
                    >
                      <option value={1}>P1 Urgent</option>
                      <option value={2}>P2 High</option>
                      <option value={3}>P3 Medium</option>
                      <option value={4}>P4 Normal</option>
                    </select>

                    <input
                      type="date"
                      aria-label="Edit due date"
                      value={task.due_at ? task.due_at.slice(0, 10) : ''}
                      onChange={(e) =>
                        void patchTask(task.id, {
                          due_at: e.target.value ? `${e.target.value}T23:59:59Z` : null,
                        })
                      }
                      className="px-2 py-1.5 rounded-lg bg-surface border border-subtle text-ink"
                    />

                    <select
                      aria-label="Link strategic goal"
                      value={task.strategic_goal_id ?? ''}
                      onChange={(e) =>
                        void patchTask(task.id, {
                          strategic_goal_id: e.target.value || null,
                        })
                      }
                      className="px-2 py-1.5 rounded-lg bg-surface border border-subtle text-ink max-w-[160px]"
                    >
                      <option value="">No Strategic Goal</option>
                      {strategicGoals.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <textarea
                  rows={2}
                  defaultValue={task.notes}
                  placeholder="Notes..."
                  onBlur={(e) => {
                    if (e.target.value !== task.notes) {
                      void patchTask(task.id, { notes: e.target.value });
                    }
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-surface border border-subtle text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-prism-cyan"
                />

                {/* Subtasks */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-ink-secondary">Subtasks</p>
                  {task.subtasks.map((sub) => (
                    <div key={sub.id} className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={sub.is_completed}
                        onChange={(e) => void flipSubtask(sub.id, e.target.checked)}
                        className="rounded border-strong"
                      />
                      <span
                        className={`flex-1 ${
                          sub.is_completed ? 'line-through text-ink-muted' : 'text-ink'
                        }`}
                      >
                        {sub.title}
                      </span>
                      <button
                        type="button"
                        aria-label="Delete subtask"
                        onClick={() => void removeSubtask(sub.id)}
                        className="text-ink-muted hover:text-rose-400"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={subtaskDraft}
                      onChange={(e) => setSubtaskDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && subtaskDraft.trim()) {
                          e.preventDefault();
                          void createSubtask(task.id, subtaskDraft.trim());
                          setSubtaskDraft('');
                        }
                      }}
                      placeholder="Add subtask..."
                      className="flex-1 px-2 py-1 rounded bg-surface border border-subtle text-xs text-ink placeholder:text-ink-muted focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!subtaskDraft.trim()) return;
                        void createSubtask(task.id, subtaskDraft.trim());
                        setSubtaskDraft('');
                      }}
                      className="px-2 py-1 rounded bg-elevated border border-subtle text-xs text-ink hover:border-prism-cyan"
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                </div>

                {/* Tags & Delete */}
                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {task.tags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-elevated border border-subtle text-ink-secondary"
                      >
                        <span>#{tag}</span>
                        <button
                          type="button"
                          aria-label={`Remove tag ${tag}`}
                          onClick={() =>
                            void updateTags(
                              task.id,
                              task.tags.filter((t) => t !== tag),
                            )
                          }
                          className="text-ink-muted hover:text-rose-400"
                        >
                          <X size={10} />
                        </button>
                      </span>
                    ))}
                    <input
                      type="text"
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && tagDraft.trim()) {
                          e.preventDefault();
                          void updateTags(task.id, [...task.tags, tagDraft.trim()]);
                          setTagDraft('');
                        }
                      }}
                      placeholder="+ tag"
                      className="w-20 px-1.5 py-0.5 rounded bg-surface border border-subtle text-[11px] text-ink placeholder:text-ink-muted focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    data-testid={`delete-task-${task.id}`}
                    onClick={() =>
                      requestDeleteConfirmation({ id: task.id, title: task.title })
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs text-rose-400 hover:bg-rose-500/10 transition-colors"
                  >
                    <Trash2 size={12} />
                    Delete
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
