import { useEffect } from 'react';
import {
  BookCheck,
  Calendar,
  CalendarClock,
  CheckSquare,
  Folder,
  Inbox,
  Kanban,
  Layers,
  List,
  Target,
  Trash2,
} from 'lucide-react';
import type { TaskView } from '../../lib/types';
import { useTodoStore } from '../../stores/useTodoStore';
import { QuickAddTask } from './QuickAddTask';
import { TodoDeleteConfirmModal } from './TodoDeleteConfirmModal';
import { TodoKanbanView } from './TodoKanbanView';
import { TodoListView } from './TodoListView';
import { TodoUndoToast } from './TodoUndoToast';

const SMART_VIEWS: {
  id: Exclude<TaskView, 'project'>;
  label: string;
  icon: typeof Inbox;
}[] = [
  { id: 'inbox', label: 'Inbox', icon: Inbox },
  { id: 'today', label: 'Today', icon: Calendar },
  { id: 'upcoming', label: 'Upcoming', icon: CalendarClock },
  { id: 'all', label: 'All Tasks', icon: Layers },
  { id: 'logbook', label: 'Logbook', icon: BookCheck },
  { id: 'trash', label: 'Trash', icon: Trash2 },
];

export function TodoWorkspace() {
  const planTab = useTodoStore((s) => s.planTab);
  const layoutMode = useTodoStore((s) => s.layoutMode);
  const activeView = useTodoStore((s) => s.activeView);
  const activeProject = useTodoStore((s) => s.activeProject);
  const showCompleted = useTodoStore((s) => s.showCompleted);
  const tasks = useTodoStore((s) => s.tasks);
  const projects = useTodoStore((s) => s.projects);
  const strategicGoals = useTodoStore((s) => s.strategicGoals);
  const viewCounts = useTodoStore((s) => s.viewCounts);
  const undoToast = useTodoStore((s) => s.undoToast);

  const setPlanTab = useTodoStore((s) => s.setPlanTab);
  const setLayoutMode = useTodoStore((s) => s.setLayoutMode);
  const setView = useTodoStore((s) => s.setView);
  const setShowCompleted = useTodoStore((s) => s.setShowCompleted);
  const requestDeleteConfirmation = useTodoStore(
    (s) => s.requestDeleteConfirmation,
  );
  const undoLastComplete = useTodoStore((s) => s.undoLastComplete);
  const hydrateTodos = useTodoStore((s) => s.hydrateTodos);

  useEffect(() => {
    void hydrateTodos();
  }, [hydrateTodos]);

  useEffect(() => {
    if (!undoToast) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
        e.preventDefault();
        void undoLastComplete();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undoToast, undoLastComplete]);

  return (
    <div className="h-full flex min-h-0 overflow-hidden">
      {/* Left Smart Views & Projects Sidebar */}
      <aside className="w-56 shrink-0 border-r border-subtle bg-surface/60 p-3 flex flex-col gap-4 overflow-y-auto">
        <div className="space-y-1">
          <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Smart Views
          </p>
          {SMART_VIEWS.map((item) => {
            const Icon = item.icon;
            const active = planTab === 'tactical' && activeView === item.id;
            const count = viewCounts[item.id];
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`smart-view-${item.id}`}
                onClick={() => {
                  setPlanTab('tactical');
                  void setView(item.id, null);
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  active
                    ? 'bg-elevated text-ink border border-strong'
                    : 'text-ink-secondary hover:text-ink hover:bg-elevated/50'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon size={15} strokeWidth={1.5} />
                  <span>{item.label}</span>
                </span>
                {count > 0 && (
                  <span className="text-[11px] text-ink-muted">{count}</span>
                )}
              </button>
            );
          })}
        </div>

        <div className="space-y-1">
          <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Projects
          </p>
          {projects.length === 0 ? (
            <p className="px-2 text-xs text-ink-muted">No projects yet</p>
          ) : (
            projects.map((proj) => {
              const active =
                planTab === 'tactical' &&
                activeView === 'project' &&
                activeProject === proj.name;
              return (
                <button
                  key={proj.name}
                  type="button"
                  onClick={() => {
                    setPlanTab('tactical');
                    void setView('project', proj.name);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                    active
                      ? 'bg-elevated text-ink border border-strong'
                      : 'text-ink-secondary hover:text-ink hover:bg-elevated/50'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <Folder size={14} strokeWidth={1.5} />
                    <span className="truncate">{proj.name}</span>
                  </span>
                  <span className="text-[11px] text-ink-muted">{proj.active_count}</span>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col overflow-y-auto p-6 gap-4">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-subtle pb-4">
          <div className="flex items-center gap-3">
            <CheckSquare size={20} strokeWidth={1.5} className="text-prism-indigo" />
            <h1 className="text-lg font-semibold tracking-tight text-ink">To-Do</h1>

            {/* Tactical | Strategic Segmented Switcher */}
            <div className="inline-flex rounded-lg border border-subtle bg-surface p-0.5 text-xs">
              <button
                type="button"
                data-testid="tab-tactical"
                onClick={() => setPlanTab('tactical')}
                className={`px-3 py-1 rounded-md font-medium transition-colors ${
                  planTab === 'tactical'
                    ? 'bg-elevated text-ink shadow-sm'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Tactical Plan
              </button>
              <button
                type="button"
                data-testid="tab-strategic"
                onClick={() => setPlanTab('strategic')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-medium transition-colors ${
                  planTab === 'strategic'
                    ? 'bg-elevated text-ink shadow-sm'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                <Target size={12} strokeWidth={1.5} className="text-prism-cyan" />
                Strategic Plan
              </button>
            </div>
          </div>

          {planTab === 'tactical' && (
            <div className="flex items-center gap-2">
              {activeView === 'trash' && tasks.length > 0 && (
                <button
                  type="button"
                  data-testid="todo-empty-trash-btn"
                  onClick={() =>
                    requestDeleteConfirmation({
                      kind: 'empty_trash',
                      id: 'all',
                      title: `${tasks.length} trashed task${tasks.length === 1 ? '' : 's'}`,
                      permanent: true,
                    })
                  }
                  className="px-2.5 py-1 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs font-medium text-rose-400 hover:bg-rose-500/20"
                >
                  Empty Trash
                </button>
              )}
              {activeView !== 'logbook' && activeView !== 'trash' && (
                <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showCompleted}
                    onChange={(e) => void setShowCompleted(e.target.checked)}
                    className="rounded border-strong"
                  />
                  Show completed
                </label>
              )}

              {activeView !== 'logbook' && activeView !== 'trash' && (
                <div className="inline-flex rounded-lg border border-subtle bg-surface p-0.5 text-xs">
                  <button
                    type="button"
                    data-testid="layout-list"
                    onClick={() => setLayoutMode('list')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md ${
                      layoutMode === 'list'
                        ? 'bg-elevated text-ink'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    <List size={13} strokeWidth={1.5} />
                    List
                  </button>
                  <button
                    type="button"
                    data-testid="layout-kanban"
                    onClick={() => setLayoutMode('kanban')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md ${
                      layoutMode === 'kanban'
                        ? 'bg-elevated text-ink'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    <Kanban size={13} strokeWidth={1.5} />
                    Kanban
                  </button>
                </div>
              )}
            </div>
          )}
        </header>

        {planTab === 'tactical' ? (
          <>
            {activeView !== 'logbook' && activeView !== 'trash' && (
              <QuickAddTask
                defaultProject={activeView === 'project' ? activeProject : null}
                strategicGoals={strategicGoals}
              />
            )}
            {layoutMode === 'list' || activeView === 'logbook' || activeView === 'trash' ? (
              <TodoListView tasks={tasks} strategicGoals={strategicGoals} />
            ) : (
              <TodoKanbanView tasks={tasks} strategicGoals={strategicGoals} />
            )}
          </>
        ) : (
          <div
            data-testid="strategic-placeholder"
            className="flex-1 rounded-xl border border-subtle bg-surface p-8 flex flex-col items-center justify-center text-center gap-2"
          >
            <Target size={28} strokeWidth={1.5} className="text-prism-cyan" />
            <p className="text-sm font-medium text-ink">
              Strategic Plan &amp; Visual Graph Suite
            </p>
            <p className="text-xs text-ink-secondary max-w-md">
              {strategicGoals.length} active strategic goal(s) tracked. Full Period Progress
              Charts, Consistency Heatmap, and Pace Indicators arrive in T-003.
            </p>
          </div>
        )}
      </div>

      <TodoDeleteConfirmModal />
      <TodoUndoToast />
    </div>
  );
}
