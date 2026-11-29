import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ChatWorkspace } from '../features/chat/ChatWorkspace';
import { SettingsWorkspace } from '../features/settings/SettingsWorkspace';
import { guardStructuredOutput } from '../lib/aiManifest';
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

  it('guards against hallucinated structuring output on fragmented notes', () => {
    const original =
      '3:47? wrong. yellow tab not the other. charger bag? plant less. 4417 no. luminous. don’t forget what.';
    const hallucinated =
      '## Key Notes\n- Action Items: Call John about the $5k budget, check server logs for high CPU usage, finish slides by Friday, plant less.';
    const guarded = guardStructuredOutput(original, hallucinated);
    expect(guarded.toLowerCase()).not.toContain('john');
    expect(guarded.toLowerCase()).not.toContain('budget');
    expect(guarded).toContain('3:47?');
    expect(guarded).toContain('yellow tab not the other.');
    expect(guarded).toContain('4417 no.');
    expect(guarded).toContain('luminous.');
  });

  it('sends a message in ChatWorkspace, dismisses switcher on Escape/outside click, and hides Qwen branding', async () => {
    useAiStore.getState().clearMessages();
    render(<ChatWorkspace />);

    expect(screen.queryByText(/Qwen/i)).not.toBeInTheDocument();
    const switcher = screen.getByTestId('chat-model-switcher-btn');
    fireEvent.click(switcher);
    expect(screen.getByTestId('chat-model-switcher-menu')).toBeInTheDocument();
    expect(screen.getByTestId('select-model-luminaflow')).toBeInTheDocument();

    // Pressing Escape dismisses the model switcher popover
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(
      screen.queryByTestId('chat-model-switcher-menu'),
    ).not.toBeInTheDocument();

    // Clicking outside dismisses the model switcher popover
    fireEvent.click(switcher);
    expect(screen.getByTestId('chat-model-switcher-menu')).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(
      screen.queryByTestId('chat-model-switcher-menu'),
    ).not.toBeInTheDocument();

    const input = screen.getByTestId('chat-composer-input');
    fireEvent.change(input, { target: { value: 'Plan my sprint' } });
    fireEvent.click(screen.getByTestId('chat-send-btn'));

    await waitFor(() => {
      expect(screen.getByText(/I am/)).toBeInTheDocument();
      expect(screen.getByText(/Create To-Do: Plan my sprint/)).toBeInTheDocument();
    });
  });

  it('renders production SettingsWorkspace with unified + Add API Provider, 3-way Theme selector, and no developer controls', async () => {
    render(<SettingsWorkspace />);
    expect(await screen.findByTestId('settings-workspace')).toBeInTheDocument();
    expect(screen.getByTestId('luminaflow-builtin-card')).toBeInTheDocument();
    expect(screen.getByTestId('download-luminaflow-btn')).toBeInTheDocument();
    expect(screen.getByTestId('test-local-ai-btn')).toBeInTheDocument();
    expect(screen.getByTestId('import-custom-gguf-btn')).toBeInTheDocument();

    // 3-way System / Dark / Light theme selector
    expect(screen.getByTestId('settings-theme-system')).toBeInTheDocument();
    expect(screen.getByTestId('settings-theme-dark')).toBeInTheDocument();
    expect(screen.getByTestId('settings-theme-light')).toBeInTheDocument();

    // No internal model branding or developer-only controls exposed
    expect(screen.queryByText(/Qwen/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId('local-port-input')).not.toBeInTheDocument();
    expect(screen.queryByTestId('local-system-prompt-input')).not.toBeInTheDocument();

    // Unified "+ Add API Provider" flow (OpenAI / Gemini / Anthropic / Ollama / Custom)
    fireEvent.click(screen.getByTestId('add-api-provider-btn'));
    expect(screen.getByTestId('add-api-provider-form')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('preset-btn-anthropic'));
    expect(
      (screen.getByTestId('provider-name-input') as HTMLInputElement).value,
    ).toBe('Anthropic Claude');
    fireEvent.change(screen.getByTestId('provider-key-input'), {
      target: { value: 'sk-ant-test-key' },
    });
    fireEvent.click(screen.getByTestId('save-api-provider-btn'));

    await waitFor(() => {
      expect(screen.getByText('Anthropic Claude')).toBeInTheDocument();
    });

    // Test Connection shows health banner
    fireEvent.click(screen.getByTestId('test-local-ai-btn'));
    expect(await screen.findByTestId('local-health-banner')).toBeInTheDocument();
  });
});
