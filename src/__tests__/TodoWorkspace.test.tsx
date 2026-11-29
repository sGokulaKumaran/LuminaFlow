import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { TodoWorkspace } from '../features/todo/TodoWorkspace';
import { resetFallbackTodos } from '../lib/todosFallback';
import { useTodoStore } from '../stores/useTodoStore';

describe('TodoWorkspace (T-002 Tactical To-Do UI)', () => {
  beforeEach(() => {
    resetFallbackTodos();
    useTodoStore.setState({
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
    });
  });

  it('creates a task via QuickAdd, expands row to add a subtask, and switches to Kanban', async () => {
    render(<TodoWorkspace />);

    const input = await screen.findByTestId('quick-add-input');
    fireEvent.change(input, { target: { value: 'Ship T-002 UI' } });
    fireEvent.click(screen.getByTestId('quick-add-submit'));

    await waitFor(() => {
      expect(screen.getByText('Ship T-002 UI')).toBeInTheDocument();
    });

    // Expand the task row
    fireEvent.click(screen.getByLabelText('Expand task details'));
    const subInput = await screen.findByPlaceholderText('Add subtask...');
    fireEvent.change(subInput, { target: { value: 'Verify Kanban drag' } });
    fireEvent.keyDown(subInput, { key: 'Enter', code: 'Enter' });

    await waitFor(() => {
      expect(screen.getByText('Verify Kanban drag')).toBeInTheDocument();
    });

    // Switch to Kanban layout
    fireEvent.click(screen.getByTestId('layout-kanban'));
    expect(screen.getByTestId('todo-kanban-view')).toBeInTheDocument();
    expect(screen.getByTestId('kanban-col-todo')).toBeInTheDocument();
    expect(screen.getByTestId('kanban-col-in_progress')).toBeInTheDocument();
    expect(screen.getByTestId('kanban-col-done')).toBeInTheDocument();
  });

  it('switches between Tactical and Strategic tabs and Smart Views', async () => {
    render(<TodoWorkspace />);

    fireEvent.click(screen.getByTestId('tab-strategic'));
    expect(screen.getByTestId('strategic-placeholder')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('smart-view-today'));
    await waitFor(() => {
      expect(screen.getByTestId('todo-empty-state')).toBeInTheDocument();
    });
  });

  it('supports Undo toast + Logbook on completion and Confirmation + Trash restore on delete', async () => {
    render(<TodoWorkspace />);

    const input = await screen.findByTestId('quick-add-input');
    fireEvent.change(input, { target: { value: 'Safe Task' } });
    fireEvent.click(screen.getByTestId('quick-add-submit'));

    await waitFor(() => {
      expect(screen.getByText('Safe Task')).toBeInTheDocument();
    });
    const taskId = useTodoStore.getState().tasks[0].id;

    // Complete -> Undo toast appears, task moves to Logbook
    fireEvent.click(screen.getByLabelText('Mark task complete'));
    expect(await screen.findByTestId('todo-undo-toast')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Safe Task')).not.toBeInTheDocument();
    });

    // Click Undo -> task returns to Inbox
    fireEvent.click(screen.getByTestId('todo-undo-btn'));
    await waitFor(() => {
      expect(screen.getByText('Safe Task')).toBeInTheDocument();
    });

    // Expand & Delete -> Confirmation dialog appears, Cancel keeps task
    fireEvent.click(screen.getByLabelText('Expand task details'));
    fireEvent.click(await screen.findByTestId(`delete-task-${taskId}`));
    expect(await screen.findByTestId('todo-delete-confirm-modal')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('todo-delete-confirm-cancel'));
    expect(screen.queryByTestId('todo-delete-confirm-modal')).not.toBeInTheDocument();
    expect(screen.getByText('Safe Task')).toBeInTheDocument();

    // Confirm Delete -> moves to Trash, Restore brings it back
    fireEvent.click(screen.getByTestId(`delete-task-${taskId}`));
    fireEvent.click(await screen.findByTestId('todo-delete-confirm-submit'));
    await waitFor(() => {
      expect(screen.queryByText('Safe Task')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('smart-view-trash'));
    expect(await screen.findByText('Safe Task')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId(`restore-task-${taskId}`));

    fireEvent.click(screen.getByTestId('smart-view-inbox'));
    expect(await screen.findByText('Safe Task')).toBeInTheDocument();
  });
});
