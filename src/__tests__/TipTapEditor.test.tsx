import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Editor } from '@tiptap/react';
import { describe, expect, it, vi } from 'vitest';
import { TipTapEditor } from '../features/notes/TipTapEditor';

describe('TipTapEditor block types, CalloutNode, SlashCommand & Inline AI', () => {
  it('inserts headings, checklist, 3x3 table, code block, callout variants, and image via URL/file', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onInlineAiAction = vi.fn().mockResolvedValue(null);
    let editorInstance: Editor | null = null;

    render(
      <TipTapEditor
        pageId="page-1"
        contentJson='{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Initial text"}]}]}'
        onChange={onChange}
        onInlineAiAction={onInlineAiAction}
        onEditorReady={(ed) => {
          editorInstance = ed;
        }}
      />,
    );

    await waitFor(() => {
      expect(editorInstance).not.toBeNull();
    });

    // Heading 1 & Heading 2
    await user.click(screen.getByTestId('toolbar-h1'));
    expect(editorInstance!.getJSON().content?.[0].type).toBe('heading');
    expect(editorInstance!.getJSON().content?.[0].attrs?.level).toBe(1);

    await user.click(screen.getByTestId('toolbar-h2'));
    expect(editorInstance!.getJSON().content?.[0].attrs?.level).toBe(2);

    // Checklist
    await user.click(screen.getByTestId('toolbar-checklist'));
    expect(editorInstance!.getHTML()).toContain('data-type="taskList"');

    // Table (3x3)
    await user.click(screen.getByTestId('toolbar-table'));
    expect(editorInstance!.getHTML()).toContain('<table');

    // Code block
    await user.click(screen.getByTestId('toolbar-code-block'));
    expect(editorInstance!.getHTML()).toContain('<pre>');

    // Callout Node + variant switching
    act(() => {
      editorInstance!.commands.setContent({
        type: 'doc',
        content: [
          {
            type: 'callout',
            attrs: { variant: 'info' },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Heads up' }] }],
          },
        ],
      });
    });

    const callout = await screen.findByTestId('callout-node');
    expect(callout).toHaveAttribute('data-callout-variant', 'info');

    await user.click(screen.getByTestId('callout-variant-warning'));
    expect(callout).toHaveAttribute('data-callout-variant', 'warning');

    await user.click(screen.getByTestId('callout-variant-tip'));
    expect(callout).toHaveAttribute('data-callout-variant', 'tip');

    await user.click(screen.getByTestId('callout-variant-danger'));
    expect(callout).toHaveAttribute('data-callout-variant', 'danger');

    // Image URL insertion
    await user.click(screen.getByTestId('toolbar-image'));
    expect(screen.getByTestId('image-picker-popover')).toBeInTheDocument();
    await user.type(
      screen.getByTestId('image-url-input'),
      'https://example.com/chart.png',
    );
    await user.type(screen.getByTestId('image-alt-input'), 'Chart');
    await user.click(screen.getByTestId('image-insert-url-btn'));
    await waitFor(() => {
      expect(editorInstance!.getHTML()).toContain('https://example.com/chart.png');
    });

    // Local Image upload -> data URI
    await user.click(screen.getByTestId('toolbar-image'));
    const fileInput = screen.getByTestId('image-file-input') as HTMLInputElement;
    const pngFile = new File(['fake-png-bytes'], 'diagram.png', {
      type: 'image/png',
    });
    await user.upload(fileInput, pngFile);
    await waitFor(() => {
      expect(editorInstance!.getHTML()).toContain('data:image/png;base64,');
    });
  });

  it('opens SlashCommand menu on / and triggers Inline AI actions via slash & bubble menu', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onInlineAiAction = vi.fn().mockResolvedValue(null);
    let editorInstance: Editor | null = null;

    render(
      <TipTapEditor
        pageId="page-2"
        contentJson='{"type":"doc","content":[{"type":"paragraph"}]}'
        onChange={onChange}
        onInlineAiAction={onInlineAiAction}
        inlineAiNotice={{
          action: 'summarize',
          message: 'AI Auto-Router wires in M6',
        }}
        onEditorReady={(ed) => {
          editorInstance = ed;
        }}
      />,
    );

    await waitFor(() => {
      expect(editorInstance).not.toBeNull();
    });

    expect(screen.getByTestId('inline-ai-notice')).toHaveTextContent(
      'AI Auto-Router wires in M6',
    );

    // Trigger SlashCommand by typing '/' into ProseMirror via TipTap view textInput
    act(() => {
      editorInstance!.commands.focus();
      editorInstance!.commands.insertContent('/');
    });

    const slashMenu = await screen.findByTestId('slash-command-menu');
    expect(slashMenu).toBeInTheDocument();

    const aiSummarizeItem = screen.getByTestId('slash-item-ai-summarize');
    await user.pointer({ target: aiSummarizeItem, keys: '[MouseLeft>]' });

    await waitFor(() => {
      expect(onInlineAiAction).toHaveBeenCalledWith('summarize', expect.any(String));
    });

    // Select text to verify BubbleMenu inline AI actions
    act(() => {
      editorInstance!.commands.setContent('<p>Draft paragraph to polish</p>');
      editorInstance!.commands.selectAll();
    });

    const rewriteBtn = await screen.findByTestId('inline-ai-rewrite');
    await user.click(rewriteBtn);
    await waitFor(() => {
      expect(onInlineAiAction).toHaveBeenCalledWith(
        'rewrite',
        expect.stringContaining('Draft paragraph to polish'),
      );
    });
  });
});
