import { create } from 'zustand';
import {
  addSubtask,
  createTask,
  deleteSubtask,
  deleteTask,
  emptyTaskTrash,
  listProjects,
  listStrategicGoals,
  listTasks,
  permanentDeleteTask,
  restoreTask,
  setTaskTags,
  toggleSubtask,
  updateTask,
} from '../lib/tauri';
import type {
  CreateTaskInput,
  ProjectSummaryDto,
  StrategicGoalDto,
  TaskDto,
  TaskStatus,
  TaskView,
  UpdateTaskInput,
} from '../lib/types';

export type TodoPlanTab = 'tactical' | 'strategic';
export type TodoLayoutMode = 'list' | 'kanban';

export interface TodoUndoToast {
  taskId: string;
  title: string;
  previousStatus: TaskStatus;
}

export interface TodoDeleteConfirmTarget {
  kind?: 'task' | 'empty_trash';
  id: string;
  title: string;
  permanent?: boolean;
}

export interface TodoViewCounts {
  inbox: number;
  today: number;
  upcoming: number;
  logbook: number;
  trash: number;
  all: number;
}

interface TodoState {
  planTab: TodoPlanTab;
  layoutMode: TodoLayoutMode;
  activeView: TaskView;
  activeProject: string | null;
  showCompleted: boolean;
  expandedTaskId: string | null;
  tasks: TaskDto[];
  projects: ProjectSummaryDto[];
  strategicGoals: StrategicGoalDto[];
  viewCounts: TodoViewCounts;
  undoToast: TodoUndoToast | null;
  deleteConfirmTarget: TodoDeleteConfirmTarget | null;
  loading: boolean;
  error: string | null;

  setPlanTab: (tab: TodoPlanTab) => void;
  setLayoutMode: (mode: TodoLayoutMode) => void;
  setView: (view: TaskView, projectName?: string | null) => Promise<void>;
  setShowCompleted: (show: boolean) => Promise<void>;
  setExpandedTaskId: (id: string | null) => void;
  hydrateTodos: () => Promise<void>;
  addTask: (input: CreateTaskInput) => Promise<TaskDto>;
  patchTask: (id: string, input: UpdateTaskInput) => Promise<void>;
  toggleTaskDone: (task: TaskDto) => Promise<void>;
  undoLastComplete: () => Promise<void>;
  dismissUndoToast: () => void;
  requestDeleteConfirmation: (target: TodoDeleteConfirmTarget) => void;
  cancelDeleteConfirmation: () => void;
  confirmDelete: () => Promise<void>;
  removeTask: (id: string) => Promise<void>;
  restoreDeletedTask: (id: string) => Promise<void>;
  emptyTrash: () => Promise<void>;
  createSubtask: (taskId: string, title: string) => Promise<void>;
  flipSubtask: (subtaskId: string, isCompleted: boolean) => Promise<void>;
  removeSubtask: (subtaskId: string) => Promise<void>;
  updateTags: (taskId: string, tags: string[]) => Promise<void>;
}

let undoTimer: ReturnType<typeof setTimeout> | null = null;

export const useTodoStore = create<TodoState>((set, get) => ({
  planTab: 'tactical',
  layoutMode: 'list',
  activeView: 'inbox',
  activeProject: null,
  showCompleted: false,
  expandedTaskId: null,
  tasks: [],
  projects: [],
  strategicGoals: [],
  viewCounts: { inbox: 0, today: 0, upcoming: 0, logbook: 0, trash: 0, all: 0 },
  undoToast: null,
  deleteConfirmTarget: null,
  loading: false,
  error: null,

  setPlanTab: (planTab) => set({ planTab }),
  setLayoutMode: (layoutMode) => set({ layoutMode }),

  setView: async (activeView, projectName = null) => {
    set({ activeView, activeProject: projectName });
    await get().hydrateTodos();
  },

  setShowCompleted: async (showCompleted) => {
    set({ showCompleted });
    await get().hydrateTodos();
  },

  setExpandedTaskId: (expandedTaskId) => set({ expandedTaskId }),

  hydrateTodos: async () => {
    const { activeView, activeProject, showCompleted } = get();
    set({ loading: true, error: null });
    try {
      const [tasks, projects, strategicGoals, allActiveAndDone, trashTasks] =
        await Promise.all([
          listTasks(activeView, activeProject ?? undefined, showCompleted),
          listProjects(),
          listStrategicGoals(false),
          listTasks('all', undefined, true),
          listTasks('trash', undefined, true),
        ]);
      const todayEnd = `${new Date().toISOString().slice(0, 10)}T23:59:59Z`;
      const activeOnly = allActiveAndDone.filter((t) => t.status !== 'done');
      const viewCounts: TodoViewCounts = {
        inbox: activeOnly.filter((t) => t.is_inbox).length,
        today: activeOnly.filter((t) => t.due_at !== null && t.due_at <= todayEnd).length,
        upcoming: activeOnly.filter((t) => t.due_at !== null).length,
        logbook: allActiveAndDone.filter((t) => t.status === 'done').length,
        trash: trashTasks.length,
        all: activeOnly.length,
      };
      set({ tasks, projects, strategicGoals, viewCounts, loading: false });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },

  addTask: async (input) => {
    const created = await createTask(input);
    await get().hydrateTodos();
    return created;
  },

  patchTask: async (id, input) => {
    await updateTask(id, input);
    await get().hydrateTodos();
  },

  toggleTaskDone: async (task) => {
    const nextStatus: TaskStatus = task.status === 'done' ? 'todo' : 'done';
    await updateTask(task.id, { status: nextStatus });
    if (nextStatus === 'done') {
      if (undoTimer) clearTimeout(undoTimer);
      set({
        undoToast: {
          taskId: task.id,
          title: task.title,
          previousStatus: task.status,
        },
      });
      undoTimer = setTimeout(() => {
        set({ undoToast: null });
        undoTimer = null;
      }, 6000);
    } else if (get().undoToast?.taskId === task.id) {
      set({ undoToast: null });
    }
    await get().hydrateTodos();
  },

  undoLastComplete: async () => {
    const toast = get().undoToast;
    if (!toast) return;
    if (undoTimer) {
      clearTimeout(undoTimer);
      undoTimer = null;
    }
    set({ undoToast: null });
    await updateTask(toast.taskId, { status: toast.previousStatus });
    await get().hydrateTodos();
  },

  dismissUndoToast: () => {
    if (undoTimer) {
      clearTimeout(undoTimer);
      undoTimer = null;
    }
    set({ undoToast: null });
  },

  requestDeleteConfirmation: (target) => set({ deleteConfirmTarget: target }),

  cancelDeleteConfirmation: () => set({ deleteConfirmTarget: null }),

  confirmDelete: async () => {
    const target = get().deleteConfirmTarget;
    if (!target) return;
    set({ deleteConfirmTarget: null });
    if (target.kind === 'empty_trash') {
      await get().emptyTrash();
      return;
    }
    if (target.permanent) {
      await permanentDeleteTask(target.id);
    } else {
      await deleteTask(target.id);
    }
    if (get().expandedTaskId === target.id) {
      set({ expandedTaskId: null });
    }
    await get().hydrateTodos();
  },

  removeTask: async (id) => {
    await deleteTask(id);
    if (get().expandedTaskId === id) {
      set({ expandedTaskId: null });
    }
    await get().hydrateTodos();
  },

  restoreDeletedTask: async (id) => {
    await restoreTask(id);
    await get().hydrateTodos();
  },

  emptyTrash: async () => {
    await emptyTaskTrash();
    await get().hydrateTodos();
  },

  createSubtask: async (taskId, title) => {
    await addSubtask(taskId, title);
    await get().hydrateTodos();
  },

  flipSubtask: async (subtaskId, isCompleted) => {
    await toggleSubtask(subtaskId, isCompleted);
    await get().hydrateTodos();
  },

  removeSubtask: async (subtaskId) => {
    await deleteSubtask(subtaskId);
    await get().hydrateTodos();
  },

  updateTags: async (taskId, tags) => {
    await setTaskTags(taskId, tags);
    await get().hydrateTodos();
  },
}));
