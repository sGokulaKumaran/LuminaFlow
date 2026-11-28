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
      showCompleted: true,
      expandedTaskId: null,
      tasks: [],
      projects: [],
      strategicGoals: [],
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
});
