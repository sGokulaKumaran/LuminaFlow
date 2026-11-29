import { useState } from 'react';
import { Calendar, Check, Target, Trash2 } from 'lucide-react';
import type { StrategicGoalDto, TaskDto, TaskStatus } from '../../lib/types';
import { useTodoStore } from '../../stores/useTodoStore';

const COLUMNS: { status: TaskStatus; label: string; accent: string }[] = [
  { status: 'todo', label: 'To Do', accent: 'border-t-ink-muted' },
  { status: 'in_progress', label: 'In Progress', accent: 'border-t-prism-cyan' },
  { status: 'done', label: 'Done', accent: 'border-t-emerald-400' },
];

interface TodoKanbanViewProps {
  tasks: TaskDto[];
  strategicGoals: StrategicGoalDto[];
}

export function TodoKanbanView({ tasks, strategicGoals }: TodoKanbanViewProps) {
  const patchTask = useTodoStore((s) => s.patchTask);
  const toggleTaskDone = useTodoStore((s) => s.toggleTaskDone);
  const requestDeleteConfirmation = useTodoStore((s) => s.requestDeleteConfirmation);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  return (
    <div
      data-testid="todo-kanban-view"
      className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start"
    >
      {COLUMNS.map((col) => {
        const colTasks = tasks.filter((t) => t.status === col.status);
        return (
          <div
            key={col.status}
            data-testid={`kanban-col-${col.status}`}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const id = e.dataTransfer.getData('text/plain') || draggingId;
              if (id) {
                void patchTask(id, { status: col.status });
              }
              setDraggingId(null);
            }}
            className={`rounded-xl border border-subtle border-t-2 ${col.accent} bg-surface p-3 min-h-[320px] space-y-2.5`}
          >
            <div className="flex items-center justify-between px-1">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                {col.label}
              </h3>
              <span className="text-xs text-ink-muted">{colTasks.length}</span>
            </div>

            {colTasks.map((task) => {
              const goal = strategicGoals.find((g) => g.id === task.strategic_goal_id);
              return (
                <div
                  key={task.id}
                  draggable
                  onDragStart={(e) => {
                    setDraggingId(task.id);
                    e.dataTransfer.setData('text/plain', task.id);
                  }}
                  onDragEnd={() => setDraggingId(null)}
                  data-testid={`kanban-card-${task.id}`}
                  className="rounded-lg border border-subtle bg-canvas p-3 space-y-2 cursor-grab active:cursor-grabbing hover:border-prism-cyan/60 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      aria-label={
                        task.status === 'done'
                          ? 'Mark task incomplete'
                          : 'Mark task complete'
                      }
                      onClick={() => void toggleTaskDone(task)}
                      className={`mt-0.5 h-4 w-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                        task.status === 'done'
                          ? 'bg-prism-cyan border-prism-cyan text-canvas'
                          : 'border-strong hover:border-prism-cyan'
                      }`}
                    >
                      {task.status === 'done' && <Check size={10} strokeWidth={2.5} />}
                    </button>
                    <p
                      className={`flex-1 text-sm font-medium ${
                        task.status === 'done' ? 'line-through text-ink-muted' : 'text-ink'
                      }`}
                    >
                      {task.title}
                    </p>
                    <button
                      type="button"
                      title="Delete task"
                      onClick={() =>
                        requestDeleteConfirmation({ id: task.id, title: task.title })
                      }
                      className="text-ink-muted hover:text-rose-400"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="px-1.5 py-0.5 rounded bg-elevated border border-subtle text-ink-secondary">
                      P{task.priority}
                    </span>
                    {task.due_at && (
                      <span className="inline-flex items-center gap-1 text-ink-muted">
                        <Calendar size={10} />
                        {task.due_at.slice(0, 10)}
                      </span>
                    )}
                    {goal && (
                      <span className="inline-flex items-center gap-1 text-prism-cyan">
                        <Target size={10} />
                        <span className="truncate max-w-[110px]">{goal.title}</span>
                      </span>
                    )}
                  </div>

                  {/* Click status pill fallback */}
                  <div className="flex items-center gap-1 pt-1">
                    {COLUMNS.filter((c) => c.status !== task.status).map((target) => (
                      <button
                        key={target.status}
                        type="button"
                        onClick={() => void patchTask(task.id, { status: target.status })}
                        className="px-2 py-0.5 rounded text-[10px] border border-subtle bg-surface text-ink-secondary hover:text-ink hover:border-strong"
                      >
                        → {target.label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
