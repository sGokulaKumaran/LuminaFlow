import { create } from 'zustand';
import {
  addSubtask,
  createTask,
  deleteSubtask,
  deleteTask,
  listProjects,
  listStrategicGoals,
  listTasks,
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
  removeTask: (id: string) => Promise<void>;
  createSubtask: (taskId: string, title: string) => Promise<void>;
  flipSubtask: (subtaskId: string, isCompleted: boolean) => Promise<void>;
  removeSubtask: (subtaskId: string) => Promise<void>;
  updateTags: (taskId: string, tags: string[]) => Promise<void>;
}

export const useTodoStore = create<TodoState>((set, get) => ({
  planTab: 'tactical',
  layoutMode: 'list',
  activeView: 'inbox',
  activeProject: null,
  showCompleted: true,
  expandedTaskId: null,
  tasks: [],
  projects: [],
  strategicGoals: [],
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
      const [tasks, projects, strategicGoals] = await Promise.all([
        listTasks(activeView, activeProject ?? undefined, showCompleted),
        listProjects(),
        listStrategicGoals(false),
      ]);
      set({ tasks, projects, strategicGoals, loading: false });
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
    await get().hydrateTodos();
  },

  removeTask: async (id) => {
    await deleteTask(id);
    if (get().expandedTaskId === id) {
      set({ expandedTaskId: null });
    }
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
