import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from '../App';
import { useAppStore } from '../stores/useAppStore';

describe('Ctrl+K Global Command Palette', () => {
  it('opens with Ctrl+K, filters commands, executes on Enter, and closes', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.queryByTestId('command-palette')).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(await screen.findByTestId('command-palette')).toBeInTheDocument();

    const input = screen.getByTestId('command-palette-input');
    await user.type(input, 'To-Do');

    expect(screen.getByTestId('command-item-switch-todo')).toBeInTheDocument();
    expect(
      screen.queryByTestId('command-item-switch-notes'),
    ).not.toBeInTheDocument();

    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(screen.queryByTestId('command-palette')).not.toBeInTheDocument();
    });
    expect(screen.getByTestId('workspace-todo')).toBeInTheDocument();
  });

  it('executes Toggle Theme on click and closes on Escape', async () => {
    const user = userEvent.setup();
    render(<App />);

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(await screen.findByTestId('command-palette')).toBeInTheDocument();

    await user.click(screen.getByTestId('command-item-toggle-theme'));
    await waitFor(() => {
      expect(screen.queryByTestId('command-palette')).not.toBeInTheDocument();
      expect(useAppStore.getState().theme).toBe('dark');
    });

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(await screen.findByTestId('command-palette')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId('command-palette')).not.toBeInTheDocument();
    });
  });
});
