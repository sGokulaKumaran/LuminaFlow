import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from '../App';

describe('Ctrl+J AiSlideOver drawer', () => {
  it('toggles the AI slide-over open and closed alongside Notes and To-Do', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.queryByTestId('ai-slide-over')).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'j', ctrlKey: true });
    expect(await screen.findByTestId('ai-slide-over')).toBeInTheDocument();
    expect(screen.getByTestId('workspace-notes')).toBeInTheDocument();

    await user.click(screen.getByTestId('nav-todo'));
    expect(screen.getByTestId('workspace-todo')).toBeInTheDocument();
    expect(screen.getByTestId('ai-slide-over')).toBeInTheDocument();
    expect(screen.getByTestId('ai-slide-over')).toHaveTextContent(/todo/i);

    fireEvent.keyDown(window, { key: 'j', ctrlKey: true });
    await waitFor(() => {
      expect(screen.queryByTestId('ai-slide-over')).not.toBeInTheDocument();
    });
  });

  it('dismisses via Escape or close button', async () => {
    const user = userEvent.setup();
    render(<App />);

    fireEvent.keyDown(window, { key: 'j', ctrlKey: true });
    expect(await screen.findByTestId('ai-slide-over')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId('ai-slide-over')).not.toBeInTheDocument();
    });

    await user.click(screen.getByTestId('ai-panel-toggle'));
    expect(await screen.findByTestId('ai-slide-over')).toBeInTheDocument();

    await user.click(screen.getByTestId('ai-slide-over-close'));
    await waitFor(() => {
      expect(screen.queryByTestId('ai-slide-over')).not.toBeInTheDocument();
    });
  });
});
