import { useEffect, useState, type FormEvent } from 'react';
import { Bell, Calendar, Flag, Folder, Plus, Target } from 'lucide-react';
import type { StrategicGoalDto, TaskPriority } from '../../lib/types';
import { useTodoStore } from '../../stores/useTodoStore';

interface QuickAddTaskProps {
  defaultProject?: string | null;
  strategicGoals: StrategicGoalDto[];
}

export function QuickAddTask({ defaultProject, strategicGoals }: QuickAddTaskProps) {
  const addTask = useTodoStore((s) => s.addTask);
  const activeView = useTodoStore((s) => s.activeView);

  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskPriority>(4);
  const [dueDate, setDueDate] = useState('');
  const [reminderTime, setReminderTime] = useState('');
  const [projectName, setProjectName] = useState(defaultProject ?? '');
  const [goalId, setGoalId] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [showOptions, setShowOptions] = useState(false);

  useEffect(() => {
    setProjectName(defaultProject ?? '');
  }, [defaultProject]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;

    const todayStr = new Date().toISOString().slice(0, 10);
    const effectiveDueDate =
      dueDate || (activeView === 'today' || reminderTime ? todayStr : '');
    const dueAt = effectiveDueDate ? `${effectiveDueDate}T23:59:59Z` : undefined;
    const reminderAt =
      reminderTime && effectiveDueDate
        ? new Date(`${effectiveDueDate}T${reminderTime}:00`).toISOString()
        : undefined;

    const proj = projectName.trim() || (defaultProject ?? '');
    const tags = tagsRaw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    await addTask({
      title: trimmed,
      priority,
      project_name: proj || undefined,
      due_at: dueAt,
      reminder_at: reminderAt,
      strategic_goal_id: goalId || undefined,
      tags: tags.length > 0 ? tags : undefined,
    });

    setTitle('');
    setPriority(4);
    setDueDate('');
    setReminderTime('');
    setGoalId('');
    setTagsRaw('');
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      data-testid="quick-add-task-form"
      className="rounded-xl border border-subtle bg-surface p-3 space-y-2.5"
    >
      <div className="flex items-center gap-2">
        <Plus size={16} strokeWidth={1.5} className="text-prism-cyan shrink-0" />
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onFocus={() => setShowOptions(true)}
          placeholder="Add a tactical task... (Enter to save)"
          data-testid="quick-add-input"
          className="flex-1 bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
        />
        <button
          type="button"
          onClick={() => setShowOptions((v) => !v)}
          className="px-2 py-1 rounded-md text-xs text-ink-secondary hover:text-ink hover:bg-elevated transition-colors"
        >
          {showOptions ? 'Less' : 'Options'}
        </button>
        <button
          type="submit"
          data-testid="quick-add-submit"
          className="px-3 py-1.5 rounded-lg bg-prism-indigo text-white text-xs font-medium hover:opacity-90 transition-opacity"
        >
          Add Task
        </button>
      </div>

      {showOptions && (
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-subtle text-xs">
          <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-canvas border border-subtle text-ink-secondary">
            <Flag size={12} strokeWidth={1.5} />
            <select
              aria-label="Priority"
              value={priority}
              onChange={(e) => setPriority(Number(e.target.value) as TaskPriority)}
              className="bg-transparent text-ink focus:outline-none"
            >
              <option value={1}>P1 Urgent</option>
              <option value={2}>P2 High</option>
              <option value={3}>P3 Medium</option>
              <option value={4}>P4 Normal</option>
            </select>
          </label>

          <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-canvas border border-subtle text-ink-secondary">
            <Calendar size={12} strokeWidth={1.5} />
            <input
              type="date"
              aria-label="Due date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="bg-transparent text-ink focus:outline-none"
            />
          </label>

          <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-canvas border border-subtle text-ink-secondary">
            <Bell size={12} strokeWidth={1.5} />
            <input
              type="time"
              aria-label="Reminder time"
              value={reminderTime}
              onChange={(e) => setReminderTime(e.target.value)}
              className="bg-transparent text-ink focus:outline-none"
            />
          </label>

          <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-canvas border border-subtle text-ink-secondary">
            <Folder size={12} strokeWidth={1.5} />
            <input
              type="text"
              placeholder="Project"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              className="w-24 bg-transparent text-ink placeholder:text-ink-muted focus:outline-none"
            />
          </label>

          <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-canvas border border-subtle text-ink-secondary">
            <Target size={12} strokeWidth={1.5} className="text-prism-cyan" />
            <select
              aria-label="Strategic Goal"
              value={goalId}
              onChange={(e) => setGoalId(e.target.value)}
              className="bg-transparent text-ink focus:outline-none max-w-[160px]"
            >
              <option value="">No Strategic Goal</option>
              {strategicGoals.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
          </label>

          <input
            type="text"
            placeholder="Tags (comma separated)"
            value={tagsRaw}
            onChange={(e) => setTagsRaw(e.target.value)}
            className="px-2 py-1 rounded-md bg-canvas border border-subtle text-ink placeholder:text-ink-muted focus:outline-none w-36"
          />
        </div>
      )}
    </form>
  );
}
