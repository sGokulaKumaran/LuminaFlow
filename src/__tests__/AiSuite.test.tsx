import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ChatWorkspace } from '../features/chat/ChatWorkspace';
import { SettingsWorkspace } from '../features/settings/SettingsWorkspace';
import {
  chunkNoteForBudget,
  extractChatStructuringNote,
  guardStructuredOutput,
  structuredJsonToMarkdown,
  synthesizeMissingWorkspaceAction,
  trimMessagesToBudget,
} from '../lib/aiManifest';
import {
  parseAiActionProposals,
  stripLiveActionMarkup,
  useAiStore,
} from '../stores/useAiStore';
import { useAppStore } from '../stores/useAppStore';
import { useNotesStore } from '../stores/useNotesStore';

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

  it('tolerates 0.8B action tag quirks and converts JSON structuring cleanly', () => {
    const quirky =
      'Done!\n[[ACTION:CREATE_TODO|task=<Submit physics lab report>|priority=p1|notes=<Due Friday>]]';
    const parsed = parseAiActionProposals(quirky);
    expect(parsed.actions).toHaveLength(1);
    expect(parsed.actions[0].title).toBe('Submit physics lab report');
    expect(parsed.actions[0].priority).toBe(1);
    expect(parsed.actions[0].notes).toBe('Due Friday');

    const md = structuredJsonToMarkdown(
      'structure',
      'organize home office, call dentist tomorrow 3pm',
      '{"sections":[{"category":"Home Office","items":[{"task":"Organize home office","due":null}]},{"category":"Errands","items":[{"task":"Call dentist","due":"tomorrow 3pm"}]}]}',
    );
    expect(md).toContain('## Home Office');
    expect(md).toContain('- [ ] Call dentist *(due: tomorrow 3pm)*');

    const chunks = chunkNoteForBudget('item '.repeat(120), 200);
    expect(chunks.length).toBeGreaterThan(2);

    const trimmed = trimMessagesToBudget(
      'system prompt',
      Array.from({ length: 10 }, (_, i) => ({
        role: i % 2 === 0 ? 'user' : 'assistant',
        content: `Turn ${i} ${'abc '.repeat(120)}`,
      })),
      2048,
      512,
    );
    expect(trimmed.length).toBeLessThan(10);
    expect(trimmed[trimmed.length - 1].content).toContain('Turn 9');

    expect(
      synthesizeMissingWorkspaceAction(
        'Create a high priority To-Do to finish lab report',
        "You're all set!",
      ),
    ).toContain('[[ACTION:CREATE_TODO|');
  });

  it('enforces strict single-task AI busy lock across Chat and Notes', async () => {
    useAiStore.getState().clearMessages();
    act(() => {
      useAppStore.getState().setAiStatus('streaming');
    });

    const inlineRes = await useNotesStore
      .getState()
      .triggerInlineAiAction('structure', 'buy milk', 'page-1');
    expect(inlineRes).toBeNull();
    expect(useNotesStore.getState().inlineAiNotice?.message).toContain(
      'AI is busy with another task',
    );

    render(<ChatWorkspace />);
    expect(screen.getByTestId('chat-ai-busy-badge')).toBeInTheDocument();
    const input = screen.getByTestId('chat-composer-input');
    fireEvent.change(input, { target: { value: 'hi' } });
    expect(screen.getByTestId('chat-send-btn')).toBeDisabled();

    await act(async () => {
      await useAiStore.getState().sendMessage('hi');
    });
    expect(useAiStore.getState().error).toContain('AI is busy');

    act(() => {
      useAiStore.getState().stopStreaming();
    });
    expect(useAppStore.getState().aiStatus).toBe('idle');
    await waitFor(() => {
      expect(screen.queryByTestId('chat-ai-busy-badge')).not.toBeInTheDocument();
    });
  });

  it('salvages/strips malformed action loops, routes Chat structuring, and prevents bubble overflow', () => {
    const broken =
      '[[ACTION:CREATE_TODO|title=Structure the messy plan|priority=p1|notes=Need milk; charge powerbank before Friday]|category=Action|due=none|due=Friday|due=Friday|due=Friday|due';
    const parsed = parseAiActionProposals(broken);
    expect(parsed.cleanText).toBe('');
    expect(parsed.actions).toHaveLength(1);
    expect(parsed.actions[0].title).toBe('Structure the messy plan');
    expect(parsed.actions[0].priority).toBe(1);

    expect(
      stripLiveActionMarkup('Here you go:\n[[ACTION:CREATE_TODO|title=Task|due=Fri'),
    ).toBe('Here you go:');

    const messy =
      'wait why did I open this tab??\n• need milk + bananas\n• charge powerbank!!\n\nstructure it for me';
    const extracted = extractChatStructuringNote(messy);
    expect(extracted).toContain('wait why did I open this tab??');
    expect(extracted).not.toContain('structure it for me');

    useAiStore.setState({
      messages: [
        {
          id: 'm-overflow-1',
          role: 'assistant',
          content:
            'UnbrokenToken_' + 'x'.repeat(240) + '\n\n```ts\nconst longLine = "' + 'y'.repeat(180) + '";\n```',
          createdAt: new Date().toISOString(),
        },
      ],
    });
    const { container } = render(<ChatWorkspace />);
    const workspace = screen.getByTestId('chat-workspace');
    expect(workspace.className).toContain('overflow-hidden');
    expect(workspace.className).toContain('min-w-0');
    const pre = container.querySelector('pre');
    expect(pre?.className).toContain('max-w-full');
    expect(pre?.className).toContain('overflow-x-auto');
    const bubbleWrapper = container.querySelector('[class*="overflow-wrap:anywhere"]');
    expect(bubbleWrapper).toBeTruthy();
  });
});
