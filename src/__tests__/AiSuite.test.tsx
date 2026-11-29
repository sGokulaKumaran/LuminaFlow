import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ChatWorkspace } from '../features/chat/ChatWorkspace';
import { SettingsWorkspace } from '../features/settings/SettingsWorkspace';
import { parseAiActionProposals, useAiStore } from '../stores/useAiStore';

describe('LuminaFlow AI Suite (useAiStore, ChatWorkspace, SettingsWorkspace)', () => {
  it('parses [[ACTION:CREATE_TODO|...]] and [[ACTION:CREATE_NOTE|...]] proposals cleanly', () => {
    const raw =
      'Here is your plan:\n[[ACTION:CREATE_TODO|title=Review notes|priority=p1|notes=Urgent]]\n[[ACTION:CREATE_NOTE|title=Weekly Plan|content=Step 1]]';
    const { cleanText, actions } = parseAiActionProposals(raw);
    expect(cleanText).toBe('Here is your plan:');
    expect(actions).toHaveLength(2);
    expect(actions[0].kind).toBe('create_todo');
    expect(actions[0].title).toBe('Review notes');
    expect(actions[0].priority).toBe(1);
    expect(actions[1].kind).toBe('create_note');
    expect(actions[1].title).toBe('Weekly Plan');
  });

  it('sends a message in ChatWorkspace and renders LuminaFlow response with action button', async () => {
    useAiStore.getState().clearMessages();
    render(<ChatWorkspace />);

    const input = screen.getByTestId('chat-composer-input');
    fireEvent.change(input, { target: { value: 'Plan my sprint' } });
    fireEvent.click(screen.getByTestId('chat-send-btn'));

    await waitFor(() => {
      expect(screen.getByText(/I am/)).toBeInTheDocument();
      expect(screen.getByText(/Create To-Do: Plan my sprint/)).toBeInTheDocument();
    });
  });

  it('renders SettingsWorkspace with Qwen 3.5 0.8B settings, prompt editor, theme toggle, and collapsible Cloud keys', async () => {
    render(<SettingsWorkspace />);
    expect(await screen.findByTestId('settings-workspace')).toBeInTheDocument();
    expect(screen.getByTestId('install-local-ai-btn')).toBeInTheDocument();
    expect(screen.getByTestId('local-model-select')).toBeInTheDocument();
    expect(screen.getByTestId('local-system-prompt-input')).toBeInTheDocument();
    expect(screen.getByTestId('test-local-ai-btn')).toBeInTheDocument();
    expect(screen.getByTestId('settings-theme-toggle')).toBeInTheDocument();

    // Cloud API keys are collapsed by default in Local-Only focus
    expect(screen.queryByText('Google Gemini')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('toggle-cloud-keys-btn'));
    expect(screen.getByText('Google Gemini')).toBeInTheDocument();
    expect(screen.getByText('OpenRouter')).toBeInTheDocument();

    // Test Connection shows health banner
    fireEvent.click(screen.getByTestId('test-local-ai-btn'));
    expect(await screen.findByTestId('local-health-banner')).toBeInTheDocument();
  });
});
