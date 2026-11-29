import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from '../App';
import { useAppStore } from '../stores/useAppStore';

describe('LeftRail navigation and theme toggle', () => {
  it('switches cleanly between Notes, To-Do, AI Chat, and Settings modes', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByTestId('workspace-notes')).toBeInTheDocument();
    expect(screen.getByTestId('lumina-logo')).toHaveAttribute(
      'data-state',
      'idle',
    );

    await user.click(screen.getByTestId('nav-todo'));
    expect(screen.getByTestId('workspace-todo')).toBeInTheDocument();
    expect(screen.queryByTestId('workspace-notes')).not.toBeInTheDocument();

    await user.click(screen.getByTestId('nav-chat'));
    expect(screen.getByTestId('workspace-chat')).toBeInTheDocument();
    expect(screen.getByTestId('chat-lumina-logo')).toBeInTheDocument();

    await user.click(screen.getByTestId('nav-settings'));
    expect(screen.getByTestId('workspace-settings')).toBeInTheDocument();

    await user.click(screen.getByTestId('nav-notes'));
    expect(screen.getByTestId('workspace-notes')).toBeInTheDocument();
  });

  it('cycles system -> dark -> light -> system theme on documentElement and persists across toggle', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(useAppStore.getState().theme).toBe('system');

    // system -> dark
    await user.click(screen.getByTestId('theme-toggle'));
    await waitFor(() => {
      expect(useAppStore.getState().theme).toBe('dark');
      expect(document.documentElement.classList.contains('dark')).toBe(true);
    });

    // dark -> light
    await user.click(screen.getByTestId('theme-toggle'));
    await waitFor(() => {
      expect(useAppStore.getState().theme).toBe('light');
      expect(document.documentElement.classList.contains('dark')).toBe(false);
    });

    // light -> system
    await user.click(screen.getByTestId('theme-toggle'));
    await waitFor(() => {
      expect(useAppStore.getState().theme).toBe('system');
    });
  });

  it('renders 1.5px strokeWidth monochrome lucide-react icons in the left rail', async () => {
    const { container } = render(<App />);
    await waitFor(() => {
      expect(useAppStore.getState().hydrated).toBe(true);
    });
    const rail = container.querySelector('aside[aria-label="Primary Navigation"]');
    expect(rail).not.toBeNull();
    const buttonIcons = rail!.querySelectorAll('button svg');
    expect(buttonIcons.length).toBeGreaterThanOrEqual(6);
    buttonIcons.forEach((svg) => {
      expect(svg).toHaveAttribute('stroke-width', '1.5');
    });
  });
});
