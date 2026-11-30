import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/react';
import { useDismissablePopover } from '../../hooks/useDismissablePopover';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Code,
  Highlighter,
  Italic,
  ListChecks,
  RemoveFormatting,
  Sparkles,
  Strikethrough,
  Underline,
  Wand2,
} from 'lucide-react';
import type { InlineAiAction } from '../../lib/types';
import { useAppStore } from '../../stores/useAppStore';
import {
  FONT_SIZE_OPTIONS,
  HIGHLIGHT_COLOR_PALETTE,
  TEXT_COLOR_PALETTE,
} from './extensions/InlineFormatting';

export interface SelectionFloatieProps {
  editor: Editor | null;
  enabled: boolean;
  onInlineAi: (action: InlineAiAction, text: string) => void;
}

type OpenSubmenu = 'textColor' | 'highlightColor' | 'fontSize' | null;

/**
 * OneNote-style non-activating Selection Mini-Toolbar (AFloatieWnd).
 * Rendered via ReactDOM.createPortal so React 18 synthetic events always bubble
 * through #root and Tippy DOM reparenting bugs cannot occur.
 */
export function SelectionFloatie({
  editor,
  enabled,
  onInlineAi,
}: SelectionFloatieProps) {
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(
    null,
  );
  const [openMenu, setOpenMenu] = useState<OpenSubmenu>(null);
  const floatieRef = useRef<HTMLDivElement>(null);
  useDismissablePopover(openMenu !== null, () => setOpenMenu(null), floatieRef);
  const [, setRenderTick] = useState(0);
  const aiBusy = useAppStore((s) => s.aiStatus !== 'idle');

  const updatePosition = useCallback(() => {
    if (!editor || editor.isDestroyed || !enabled) {
      setCoords(null);
      return;
    }

    const { state, view } = editor;
    const { selection } = state;

    if (
      selection.empty ||
      editor.isActive('codeBlock') ||
      editor.isActive('image')
    ) {
      setCoords(null);
      setOpenMenu(null);
      return;
    }

    try {
      const start = view.coordsAtPos(selection.from);
      const end = view.coordsAtPos(selection.to);
      const midX = (start.left + end.right) / 2;
      const topY = Math.min(start.top, end.top) - 48;
      const clampedLeft = Math.max(
        180,
        Math.min(window.innerWidth - 180, midX),
      );
      const clampedTop = topY < 12 ? Math.max(start.bottom, end.bottom) + 10 : topY;

      setCoords({ top: clampedTop, left: clampedLeft });
      setRenderTick((t) => t + 1);
    } catch {
      setCoords(null);
    }
  }, [editor, enabled]);

  useEffect(() => {
    if (!enabled) {
      setCoords(null);
      setOpenMenu(null);
    }
  }, [enabled]);

  useEffect(() => {
    if (!editor) return;
    const handleUpdate = () => updatePosition();
    const handleBlur = () => {
      // Delay check slightly so portal clicks (preventDefault on mousedown) stay open
      requestAnimationFrame(() => {
        if (!editor.isDestroyed && !editor.isFocused) {
          setCoords(null);
          setOpenMenu(null);
        }
      });
    };

    editor.on('selectionUpdate', handleUpdate);
    editor.on('transaction', handleUpdate);
    editor.on('focus', handleUpdate);
    editor.on('blur', handleBlur);
    window.addEventListener('scroll', handleUpdate, true);
    window.addEventListener('resize', handleUpdate);

    return () => {
      editor.off('selectionUpdate', handleUpdate);
      editor.off('transaction', handleUpdate);
      editor.off('focus', handleUpdate);
      editor.off('blur', handleBlur);
      window.removeEventListener('scroll', handleUpdate, true);
      window.removeEventListener('resize', handleUpdate);
    };
  }, [editor, updatePosition]);

  if (!editor || editor.isDestroyed || !enabled || !coords) {
    return null;
  }

  const getSelectedText = (): string => {
    const { from, to } = editor.state.selection;
    return editor.state.doc.textBetween(from, to, ' ').trim() || editor.getText();
  };

  const activeTextColor =
    (editor.getAttributes('textColor').color as string | undefined) || '';
  const activeHighlightColor =
    (editor.getAttributes('highlight').color as string | undefined) || '';
  const activeFontSize =
    (editor.getAttributes('fontSize').size as string | undefined) || '';

  return createPortal(
    <div
      ref={floatieRef}
      data-testid="editor-bubble-menu"
      onMouseDown={(e) => {
        // Non-activating floatie (mirrors OneNote WS_EX_NOACTIVATE):
        // prevents ProseMirror from losing focus or collapsing selection.
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{
        top: `${coords.top}px`,
        left: `${coords.left}px`,
        transform: 'translateX(-50%)',
      }}
      className="fixed z-[100] flex items-center gap-0.5 rounded-xl border border-strong bg-surface p-1 shadow-2xl"
    >
      <button
        type="button"
        data-testid="bubble-bold"
        title="Bold (Ctrl+B)"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().toggleBold().run()}
        className={`rounded-md p-1.5 text-xs ${
          editor.isActive('bold')
            ? 'bg-elevated text-prism-cyan'
            : 'text-ink-secondary hover:bg-elevated hover:text-ink'
        }`}
      >
        <Bold size={13} strokeWidth={1.75} />
      </button>
      <button
        type="button"
        data-testid="bubble-italic"
        title="Italic (Ctrl+I)"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().toggleItalic().run()}
        className={`rounded-md p-1.5 text-xs ${
          editor.isActive('italic')
            ? 'bg-elevated text-prism-cyan'
            : 'text-ink-secondary hover:bg-elevated hover:text-ink'
        }`}
      >
        <Italic size={13} strokeWidth={1.75} />
      </button>
      <button
        type="button"
        data-testid="bubble-underline"
        title="Underline (Ctrl+U)"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
        className={`rounded-md p-1.5 text-xs ${
          editor.isActive('underline')
            ? 'bg-elevated text-prism-cyan'
            : 'text-ink-secondary hover:bg-elevated hover:text-ink'
        }`}
      >
        <Underline size={13} strokeWidth={1.75} />
      </button>
      <button
        type="button"
        data-testid="bubble-strike"
        title="Strikethrough"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().toggleStrike().run()}
        className={`rounded-md p-1.5 text-xs ${
          editor.isActive('strike')
            ? 'bg-elevated text-prism-cyan'
            : 'text-ink-secondary hover:bg-elevated hover:text-ink'
        }`}
      >
        <Strikethrough size={13} strokeWidth={1.75} />
      </button>
      <button
        type="button"
        data-testid="bubble-code"
        title="Inline Code"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().toggleCode().run()}
        className={`rounded-md p-1.5 text-xs ${
          editor.isActive('code')
            ? 'bg-elevated text-prism-cyan'
            : 'text-ink-secondary hover:bg-elevated hover:text-ink'
        }`}
      >
        <Code size={13} strokeWidth={1.75} />
      </button>

      <span className="mx-0.5 h-4 w-px bg-border-subtle" />

      {/* Text Color Picker */}
      <div className="relative">
        <button
          type="button"
          data-testid="bubble-text-color"
          title="Text Color"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() =>
            setOpenMenu((m) => (m === 'textColor' ? null : 'textColor'))
          }
          className="flex flex-col items-center justify-center rounded-md px-1.5 py-1 text-xs font-bold text-ink hover:bg-elevated"
        >
          <span className="leading-none text-[11px]">A</span>
          <span
            className="mt-0.5 h-1 w-3 rounded-full"
            style={{ backgroundColor: activeTextColor || 'var(--prism-cyan)' }}
          />
        </button>
        {openMenu === 'textColor' && (
          <div
            data-testid="bubble-text-color-popover"
            onMouseDown={(e) => e.preventDefault()}
            className="absolute left-0 top-full z-[110] mt-1.5 flex flex-wrap gap-1.5 w-40 rounded-xl border border-strong bg-surface p-2 shadow-2xl"
          >
            {TEXT_COLOR_PALETTE.map((c) => (
              <button
                key={c.label}
                type="button"
                data-testid={`bubble-text-color-${c.label.toLowerCase()}`}
                title={c.label}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (c.value) {
                    editor.chain().focus().setTextColor(c.value).run();
                  } else {
                    editor.chain().focus().unsetTextColor().run();
                  }
                  setOpenMenu(null);
                }}
                style={{
                  backgroundColor: c.value || 'transparent',
                }}
                className={`h-5 w-5 rounded-full border transition-transform hover:scale-110 ${
                  c.value === activeTextColor
                    ? 'border-white ring-2 ring-prism-cyan'
                    : 'border-strong'
                } ${!c.value ? 'flex items-center justify-center text-[9px] text-ink-muted' : ''}`}
              >
                {!c.value ? '×' : ''}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Multi-Color Highlighter Picker */}
      <div className="relative">
        <button
          type="button"
          data-testid="bubble-highlight"
          title="Highlight Color (Ctrl+Shift+H)"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() =>
            setOpenMenu((m) =>
              m === 'highlightColor' ? null : 'highlightColor',
            )
          }
          className={`flex flex-col items-center justify-center rounded-md px-1.5 py-1 text-xs ${
            editor.isActive('highlight')
              ? 'bg-elevated text-prism-cyan'
              : 'text-ink-secondary hover:bg-elevated hover:text-ink'
          }`}
        >
          <Highlighter size={12} strokeWidth={1.75} />
          <span
            className="mt-0.5 h-1 w-3 rounded-full"
            style={{
              backgroundColor: activeHighlightColor || '#FACC15',
            }}
          />
        </button>
        {openMenu === 'highlightColor' && (
          <div
            data-testid="bubble-highlight-popover"
            onMouseDown={(e) => e.preventDefault()}
            className="absolute left-0 top-full z-[110] mt-1.5 flex items-center gap-1.5 rounded-xl border border-strong bg-surface p-2 shadow-2xl"
          >
            {HIGHLIGHT_COLOR_PALETTE.map((h) => (
              <button
                key={h.label}
                type="button"
                data-testid={`bubble-highlight-${h.label.toLowerCase()}`}
                title={`Highlight ${h.label}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  editor.chain().focus().setHighlight({ color: h.value }).run();
                  setOpenMenu(null);
                }}
                style={{ backgroundColor: h.swatch }}
                className="h-5 w-5 rounded-full border border-strong transition-transform hover:scale-110"
              />
            ))}
            <button
              type="button"
              data-testid="bubble-highlight-clear"
              title="Clear Highlight"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                editor.chain().focus().unsetHighlight().run();
                setOpenMenu(null);
              }}
              className="flex h-5 w-5 items-center justify-center rounded-full border border-strong text-[10px] text-ink-muted hover:text-ink"
            >
              ×
            </button>
          </div>
        )}
      </div>

      {/* Font Size Selector */}
      <div className="relative">
        <button
          type="button"
          data-testid="bubble-font-size"
          title="Font Size"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() =>
            setOpenMenu((m) => (m === 'fontSize' ? null : 'fontSize'))
          }
          className="rounded-md px-1.5 py-1 text-[11px] font-medium text-ink-secondary hover:bg-elevated hover:text-ink"
        >
          {activeFontSize ? activeFontSize.replace('px', '') : 'Size'}
        </button>
        {openMenu === 'fontSize' && (
          <div
            onMouseDown={(e) => e.preventDefault()}
            className="absolute left-0 top-full z-[110] mt-1.5 flex flex-col gap-0.5 rounded-xl border border-strong bg-surface p-1 shadow-2xl"
          >
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                editor.chain().focus().unsetFontSize().run();
                setOpenMenu(null);
              }}
              className="rounded-md px-2 py-1 text-left text-[11px] text-ink-secondary hover:bg-elevated hover:text-ink"
            >
              Default
            </button>
            {FONT_SIZE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  editor.chain().focus().setFontSize(opt.value).run();
                  setOpenMenu(null);
                }}
                className={`rounded-md px-2 py-1 text-left text-[11px] hover:bg-elevated ${
                  activeFontSize === opt.value
                    ? 'text-prism-cyan font-semibold'
                    : 'text-ink'
                }`}
              >
                {opt.label}px
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Text Alignment */}
      <button
        type="button"
        title="Align Left"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().setTextAlign('left').run()}
        className="rounded-md p-1 text-ink-secondary hover:bg-elevated hover:text-ink"
      >
        <AlignLeft size={12} strokeWidth={1.75} />
      </button>
      <button
        type="button"
        title="Align Center"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().setTextAlign('center').run()}
        className="rounded-md p-1 text-ink-secondary hover:bg-elevated hover:text-ink"
      >
        <AlignCenter size={12} strokeWidth={1.75} />
      </button>
      <button
        type="button"
        title="Align Right"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().setTextAlign('right').run()}
        className="rounded-md p-1 text-ink-secondary hover:bg-elevated hover:text-ink"
      >
        <AlignRight size={12} strokeWidth={1.75} />
      </button>

      {/* Clear Formatting */}
      <button
        type="button"
        data-testid="bubble-clear-format"
        title="Clear Formatting"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() =>
          editor.chain().focus().unsetAllMarks().unsetTextAlign().run()
        }
        className="rounded-md p-1 text-ink-secondary hover:bg-elevated hover:text-ink"
      >
        <RemoveFormatting size={13} strokeWidth={1.75} />
      </button>

      <span className="mx-0.5 h-4 w-px bg-border-subtle" />

      {/* Inline AI Actions */}
      <button
        type="button"
        data-testid="inline-ai-rewrite"
        disabled={aiBusy}
        title={aiBusy ? 'AI is busy with another task' : 'Rewrite selection with AI'}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onInlineAi('rewrite', getSelectedText())}
        className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-ink hover:bg-elevated disabled:opacity-45"
      >
        <Wand2 size={12} strokeWidth={1.5} className="text-prism-cyan" />
        <span>Rewrite</span>
      </button>
      <button
        type="button"
        data-testid="inline-ai-summarize"
        disabled={aiBusy}
        title={aiBusy ? 'AI is busy with another task' : 'Summarize selection with AI'}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onInlineAi('summarize', getSelectedText())}
        className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-ink hover:bg-elevated disabled:opacity-45"
      >
        <Sparkles size={12} strokeWidth={1.5} className="text-prism-cyan" />
        <span>Summarize</span>
      </button>
      <button
        type="button"
        data-testid="inline-ai-extract-todos"
        disabled={aiBusy}
        title={aiBusy ? 'AI is busy with another task' : 'Extract To-Dos from selection'}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onInlineAi('extract_todos', getSelectedText())}
        className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-ink hover:bg-elevated disabled:opacity-45"
      >
        <ListChecks size={12} strokeWidth={1.5} className="text-prism-cyan" />
        <span>To-Dos</span>
      </button>
    </div>,
    document.body,
  );
}
