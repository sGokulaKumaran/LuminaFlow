import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import Table from '@tiptap/extension-table';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TableRow from '@tiptap/extension-table-row';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import { BubbleMenu, EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { common, createLowlight } from 'lowlight';
import {
  Bold,
  CheckSquare,
  Code,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Image as ImageIcon,
  Info,
  Italic,
  ListChecks,
  Sparkles,
  Strikethrough,
  Table as TableIcon,
  Underline,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type { InlineAiAction, InlineAiResultDto } from '../../lib/types';
import type { InlineAiNotice } from '../../stores/useNotesStore';
import { CalloutNode } from './extensions/CalloutNode';
import { HighlightMark, UnderlineMark } from './extensions/InlineFormatting';
import {
  buildSlashCommandItems,
  createSlashSuggestion,
  SlashCommand,
} from './extensions/SlashCommand';
import './editor.css';

const lowlight = createLowlight(common);

function parseInitialContent(raw: string): Record<string, unknown> | string {
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return raw || '<p></p>';
  }
}

export interface TipTapEditorProps {
  pageId: string;
  contentJson: string;
  onChange: (contentJson: string, plainText: string) => void;
  onInlineAiAction: (
    action: InlineAiAction,
    text: string,
  ) => Promise<InlineAiResultDto | null>;
  inlineAiNotice?: InlineAiNotice | null;
  onDismissNotice?: () => void;
  onEditorReady?: (editor: Editor | null) => void;
  showToolbar?: boolean;
  autoFocus?: boolean;
  compact?: boolean;
  useExternalHistory?: boolean;
  externalSyncVersion?: number;
}

export function TipTapEditor({
  pageId,
  contentJson,
  onChange,
  onInlineAiAction,
  inlineAiNotice,
  onDismissNotice,
  onEditorReady,
  showToolbar = true,
  autoFocus = false,
  compact = false,
  useExternalHistory = false,
  externalSyncVersion = 0,
}: TipTapEditorProps) {
  const [imagePopoverOpen, setImagePopoverOpen] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [imageAlt, setImageAlt] = useState('');

  const lastLoadedPageIdRef = useRef<string>(pageId);
  const lastSyncVersionRef = useRef<number>(externalSyncVersion);
  const hasAutoFocusedRef = useRef(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const showToolbarRef = useRef(showToolbar);
  showToolbarRef.current = showToolbar;
  const compactRef = useRef(compact);
  compactRef.current = compact;

  const editorRef = useRef<Editor | null>(null);

  const handleInlineAi = useCallback(
    async (action: InlineAiAction, text: string) => {
      const targetText =
        text.trim() || editorRef.current?.getText().trim() || '';
      const result = await onInlineAiAction(action, targetText);
      const activeEditor = editorRef.current;
      if (!result || !activeEditor) return;
      if (action === 'rewrite' && !activeEditor.state.selection.empty) {
        activeEditor
          .chain()
          .focus()
          .insertContent(result.text)
          .run();
      } else if (result.text.trim()) {
        activeEditor
          .chain()
          .focus()
          .insertContent({
            type: 'callout',
            attrs: { variant: 'info' },
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: result.text }],
              },
            ],
          })
          .run();
      }
    },
    [onInlineAiAction],
  );

  const handleInlineAiRef = useRef(handleInlineAi);
  handleInlineAiRef.current = handleInlineAi;

  const openImagePicker = useCallback(() => {
    setImagePopoverOpen(true);
  }, []);

  const slashItems = useMemo(
    () =>
      buildSlashCommandItems({
        onOpenImagePicker: openImagePicker,
        onRunInlineAi: (action, text) => {
          void handleInlineAiRef.current(action, text);
        },
      }),
    [openImagePicker],
  );

  const slashItemsRef = useRef(slashItems);
  slashItemsRef.current = slashItems;

  const extensions = useMemo(
    () => [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        codeBlock: false,
        ...(useExternalHistory ? { history: false } : {}),
      }),
      UnderlineMark,
      HighlightMark,
      Placeholder.configure({
        placeholder: "Start writing, or type '/' for blocks & AI commands...",
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      CodeBlockLowlight.configure({ lowlight }),
      Image.configure({ allowBase64: true, inline: false }),
      CalloutNode,
      SlashCommand.configure({
        suggestion: createSlashSuggestion(() => slashItemsRef.current),
      }),
    ],
    [useExternalHistory],
  );

  const editor = useEditor({
    extensions,
    content: parseInitialContent(contentJson),
    editorProps: {
      attributes: {
        class: 'focus:outline-none',
      },
      handleKeyDown: (_view, event) => {
        if (event.ctrlKey || event.metaKey) {
          const key = (event.key ?? '').toLowerCase();
          if (key === 'k' || key === 'j') {
            return false;
          }
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const json = JSON.stringify(ed.getJSON());
      const plain = ed.getText({ blockSeparator: '\n' });
      onChangeRef.current(json, plain);
    },
  });

  editorRef.current = editor;

  useEffect(() => {
    onEditorReady?.(editor);
    if (editor && autoFocus && !hasAutoFocusedRef.current) {
      hasAutoFocusedRef.current = true;
      requestAnimationFrame(() => {
        if (!editor.isDestroyed) {
          editor.commands.focus('end');
        }
      });
    }
  }, [editor, onEditorReady, autoFocus]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const pageChanged = lastLoadedPageIdRef.current !== pageId;
    const historySynced = lastSyncVersionRef.current !== externalSyncVersion;
    if (pageChanged || historySynced) {
      lastLoadedPageIdRef.current = pageId;
      lastSyncVersionRef.current = externalSyncVersion;
      const currentJson = JSON.stringify(editor.getJSON());
      if (currentJson !== contentJson) {
        editor.commands.setContent(parseInitialContent(contentJson), false);
      }
    }
  }, [editor, pageId, contentJson, externalSyncVersion]);

  const insertImageSrc = useCallback(
    (src: string, altText?: string) => {
      const trimmed = src.trim();
      if (!trimmed || !editor) return;
      editor
        .chain()
        .focus()
        .setImage({ src: trimmed, alt: altText?.trim() || 'Image' })
        .run();
      setImageUrl('');
      setImageAlt('');
      setImagePopoverOpen(false);
    },
    [editor],
  );

  const handleLocalImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        insertImageSrc(reader.result, file.name);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const getSelectedText = (): string => {
    if (!editor) return '';
    const { from, to } = editor.state.selection;
    return editor.state.doc.textBetween(from, to, ' ').trim() || editor.getText();
  };

  return (
    <div data-testid="tiptap-editor" className="flex min-h-0 flex-1 flex-col">
      {/* Compact Block Toolbar */}
      {showToolbar && (
        <div
          data-testid="editor-toolbar"
          className="relative flex flex-wrap items-center gap-1 border-b border-subtle pb-2 mb-2"
        >
        <button
          type="button"
          data-testid="toolbar-h1"
          title="Heading 1"
          onClick={() =>
            editor?.chain().focus().toggleHeading({ level: 1 }).run()
          }
          className={`rounded-md p-1.5 text-xs transition-colors ${
            editor?.isActive('heading', { level: 1 })
              ? 'bg-elevated text-prism-cyan'
              : 'text-ink-secondary hover:bg-elevated hover:text-ink'
          }`}
        >
          <Heading1 size={15} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          data-testid="toolbar-h2"
          title="Heading 2"
          onClick={() =>
            editor?.chain().focus().toggleHeading({ level: 2 }).run()
          }
          className={`rounded-md p-1.5 text-xs transition-colors ${
            editor?.isActive('heading', { level: 2 })
              ? 'bg-elevated text-prism-cyan'
              : 'text-ink-secondary hover:bg-elevated hover:text-ink'
          }`}
        >
          <Heading2 size={15} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          data-testid="toolbar-h3"
          title="Heading 3"
          onClick={() =>
            editor?.chain().focus().toggleHeading({ level: 3 }).run()
          }
          className={`rounded-md p-1.5 text-xs transition-colors ${
            editor?.isActive('heading', { level: 3 })
              ? 'bg-elevated text-prism-cyan'
              : 'text-ink-secondary hover:bg-elevated hover:text-ink'
          }`}
        >
          <Heading3 size={15} strokeWidth={1.5} />
        </button>

        <span className="mx-1 h-4 w-px bg-border-subtle" />

        <button
          type="button"
          data-testid="toolbar-bold"
          title="Bold (Ctrl+B)"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor?.chain().focus().toggleBold().run()}
          className={`rounded-md p-1.5 text-xs transition-colors ${
            editor?.isActive('bold')
              ? 'bg-elevated text-prism-cyan'
              : 'text-ink-secondary hover:bg-elevated hover:text-ink'
          }`}
        >
          <Bold size={15} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          data-testid="toolbar-italic"
          title="Italic (Ctrl+I)"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
          className={`rounded-md p-1.5 text-xs transition-colors ${
            editor?.isActive('italic')
              ? 'bg-elevated text-prism-cyan'
              : 'text-ink-secondary hover:bg-elevated hover:text-ink'
          }`}
        >
          <Italic size={15} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          data-testid="toolbar-underline"
          title="Underline (Ctrl+U)"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor?.chain().focus().toggleUnderline().run()}
          className={`rounded-md p-1.5 text-xs transition-colors ${
            editor?.isActive('underline')
              ? 'bg-elevated text-prism-cyan'
              : 'text-ink-secondary hover:bg-elevated hover:text-ink'
          }`}
        >
          <Underline size={15} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          data-testid="toolbar-strike"
          title="Strikethrough"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor?.chain().focus().toggleStrike().run()}
          className={`rounded-md p-1.5 text-xs transition-colors ${
            editor?.isActive('strike')
              ? 'bg-elevated text-prism-cyan'
              : 'text-ink-secondary hover:bg-elevated hover:text-ink'
          }`}
        >
          <Strikethrough size={15} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          data-testid="toolbar-highlight"
          title="Highlight (Ctrl+Shift+H)"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor?.chain().focus().toggleHighlight().run()}
          className={`rounded-md p-1.5 text-xs transition-colors ${
            editor?.isActive('highlight')
              ? 'bg-elevated text-prism-cyan'
              : 'text-ink-secondary hover:bg-elevated hover:text-ink'
          }`}
        >
          <Highlighter size={15} strokeWidth={1.5} />
        </button>

        <span className="mx-1 h-4 w-px bg-border-subtle" />

        <button
          type="button"
          data-testid="toolbar-checklist"
          title="Checklist"
          onClick={() => editor?.chain().focus().toggleTaskList().run()}
          className={`rounded-md p-1.5 text-xs transition-colors ${
            editor?.isActive('taskList')
              ? 'bg-elevated text-prism-cyan'
              : 'text-ink-secondary hover:bg-elevated hover:text-ink'
          }`}
        >
          <CheckSquare size={15} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          data-testid="toolbar-table"
          title="Insert 3x3 Table"
          onClick={() =>
            editor
              ?.chain()
              .focus()
              .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
              .run()
          }
          className={`rounded-md p-1.5 text-xs transition-colors ${
            editor?.isActive('table')
              ? 'bg-elevated text-prism-cyan'
              : 'text-ink-secondary hover:bg-elevated hover:text-ink'
          }`}
        >
          <TableIcon size={15} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          data-testid="toolbar-code-block"
          title="Code Block"
          onClick={() => editor?.chain().focus().toggleCodeBlock().run()}
          className={`rounded-md p-1.5 text-xs transition-colors ${
            editor?.isActive('codeBlock')
              ? 'bg-elevated text-prism-cyan'
              : 'text-ink-secondary hover:bg-elevated hover:text-ink'
          }`}
        >
          <Code2 size={15} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          data-testid="toolbar-callout"
          title="Callout Block"
          onClick={() =>
            editor?.chain().focus().toggleCallout({ variant: 'info' }).run()
          }
          className={`rounded-md p-1.5 text-xs transition-colors ${
            editor?.isActive('callout')
              ? 'bg-elevated text-prism-cyan'
              : 'text-ink-secondary hover:bg-elevated hover:text-ink'
          }`}
        >
          <Info size={15} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          data-testid="toolbar-image"
          title="Insert Image"
          onClick={() => setImagePopoverOpen((prev) => !prev)}
          className="rounded-md p-1.5 text-xs text-ink-secondary hover:bg-elevated hover:text-ink transition-colors"
        >
          <ImageIcon size={15} strokeWidth={1.5} />
        </button>

        <span className="ml-auto text-[11px] text-ink-muted hidden sm:inline">
          Type <kbd className="rounded border border-subtle px-1 py-0.5 text-[10px]">/</kbd> for blocks &amp; AI
        </span>

        {imagePopoverOpen && (
          <div
            data-testid="image-picker-popover"
            className="absolute left-0 top-10 z-30 w-72 rounded-xl border border-strong bg-surface p-3 shadow-prism space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">Insert Image</span>
              <button
                type="button"
                aria-label="Close image picker"
                onClick={() => setImagePopoverOpen(false)}
                className="text-ink-muted hover:text-ink"
              >
                <X size={14} strokeWidth={1.5} />
              </button>
            </div>
            <input
              type="url"
              data-testid="image-url-input"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="https://example.com/image.png"
              className="w-full rounded-lg border border-subtle bg-canvas px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-prism-cyan focus:outline-none"
            />
            <input
              type="text"
              data-testid="image-alt-input"
              value={imageAlt}
              onChange={(e) => setImageAlt(e.target.value)}
              placeholder="Alt text (optional)"
              className="w-full rounded-lg border border-subtle bg-canvas px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-prism-cyan focus:outline-none"
            />
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-subtle bg-elevated px-2.5 py-1.5 text-xs text-ink-secondary hover:text-ink">
                <Upload size={13} strokeWidth={1.5} />
                <span>Local File</span>
                <input
                  type="file"
                  accept="image/*"
                  data-testid="image-file-input"
                  onChange={handleLocalImageUpload}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                data-testid="image-insert-url-btn"
                disabled={!imageUrl.trim()}
                onClick={() => insertImageSrc(imageUrl, imageAlt)}
                className="rounded-lg bg-prism-indigo px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40 hover:opacity-90"
              >
                Insert URL
              </button>
            </div>
          </div>
        )}
        </div>
      )}

      {/* Inline AI Notification Banner */}
      {inlineAiNotice && (
        <div
          data-testid="inline-ai-notice"
          className={`mb-2 flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-xs ${
            inlineAiNotice.isError
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
              : 'border-prism-cyan/40 bg-prism-indigo/10 text-ink'
          }`}
        >
          <div className="flex items-center gap-2">
            <Sparkles size={14} strokeWidth={1.5} className="text-prism-cyan shrink-0" />
            <span>{inlineAiNotice.message}</span>
          </div>
          {onDismissNotice && (
            <button
              type="button"
              data-testid="inline-ai-notice-dismiss"
              onClick={onDismissNotice}
              className="text-ink-muted hover:text-ink"
            >
              <X size={13} strokeWidth={1.5} />
            </button>
          )}
        </div>
      )}

      {/* Selection Bubble Menu — wrapped in a stable div and never conditionally
          unmounted on toolbar toggle so Tippy's DOM reparenting cannot trigger
          React's removeChild NotFoundError when switching panels */}
      <div className="contents">
        {editor && (
          <BubbleMenu
            editor={editor}
            tippyOptions={{ duration: 120, appendTo: () => document.body }}
            shouldShow={({ editor: ed, state }) =>
              !ed.isDestroyed &&
              (!compactRef.current || showToolbarRef.current) &&
              !state.selection.empty &&
              !ed.isActive('codeBlock') &&
              !ed.isActive('image')
            }
          >
            <div
              data-testid="editor-bubble-menu"
              onMouseDown={(e) => e.preventDefault()}
              className="flex items-center gap-0.5 rounded-xl border border-strong bg-surface p-1 shadow-prism"
            >
              <button
                type="button"
                data-testid="bubble-bold"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().toggleBold().run()}
                className={`rounded-md p-1.5 text-xs ${
                  editor.isActive('bold')
                    ? 'bg-elevated text-prism-cyan'
                    : 'text-ink-secondary hover:bg-elevated hover:text-ink'
                }`}
                title="Bold (Ctrl+B)"
              >
                <Bold size={13} strokeWidth={1.5} />
              </button>
              <button
                type="button"
                data-testid="bubble-italic"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().toggleItalic().run()}
                className={`rounded-md p-1.5 text-xs ${
                  editor.isActive('italic')
                    ? 'bg-elevated text-prism-cyan'
                    : 'text-ink-secondary hover:bg-elevated hover:text-ink'
                }`}
                title="Italic (Ctrl+I)"
              >
                <Italic size={13} strokeWidth={1.5} />
              </button>
              <button
                type="button"
                data-testid="bubble-underline"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().toggleUnderline().run()}
                className={`rounded-md p-1.5 text-xs ${
                  editor.isActive('underline')
                    ? 'bg-elevated text-prism-cyan'
                    : 'text-ink-secondary hover:bg-elevated hover:text-ink'
                }`}
                title="Underline (Ctrl+U)"
              >
                <Underline size={13} strokeWidth={1.5} />
              </button>
              <button
                type="button"
                data-testid="bubble-strike"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().toggleStrike().run()}
                className={`rounded-md p-1.5 text-xs ${
                  editor.isActive('strike')
                    ? 'bg-elevated text-prism-cyan'
                    : 'text-ink-secondary hover:bg-elevated hover:text-ink'
                }`}
                title="Strikethrough"
              >
                <Strikethrough size={13} strokeWidth={1.5} />
              </button>
              <button
                type="button"
                data-testid="bubble-highlight"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().toggleHighlight().run()}
                className={`rounded-md p-1.5 text-xs ${
                  editor.isActive('highlight')
                    ? 'bg-elevated text-prism-cyan'
                    : 'text-ink-secondary hover:bg-elevated hover:text-ink'
                }`}
                title="Highlight (Ctrl+Shift+H)"
              >
                <Highlighter size={13} strokeWidth={1.5} />
              </button>
              <button
                type="button"
                data-testid="bubble-code"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().toggleCode().run()}
                className={`rounded-md p-1.5 text-xs ${
                  editor.isActive('code')
                    ? 'bg-elevated text-prism-cyan'
                    : 'text-ink-secondary hover:bg-elevated hover:text-ink'
                }`}
                title="Inline Code"
              >
                <Code size={13} strokeWidth={1.5} />
              </button>

              <span className="mx-1 h-4 w-px bg-border-subtle" />

              <button
                type="button"
                data-testid="inline-ai-rewrite"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void handleInlineAi('rewrite', getSelectedText())}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-ink hover:bg-elevated"
              >
                <Wand2 size={12} strokeWidth={1.5} className="text-prism-cyan" />
                <span>Rewrite</span>
              </button>
              <button
                type="button"
                data-testid="inline-ai-summarize"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void handleInlineAi('summarize', getSelectedText())}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-ink hover:bg-elevated"
              >
                <Sparkles size={12} strokeWidth={1.5} className="text-prism-cyan" />
                <span>Summarize</span>
              </button>
              <button
                type="button"
                data-testid="inline-ai-extract-todos"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() =>
                  void handleInlineAi('extract_todos', getSelectedText())
                }
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-ink hover:bg-elevated"
              >
                <ListChecks size={12} strokeWidth={1.5} className="text-prism-cyan" />
                <span>Extract To-Dos</span>
              </button>
            </div>
          </BubbleMenu>
        )}
      </div>

      {/* Editor Surface */}
      <div
        className={`lumina-tiptap ${compact ? 'lumina-tiptap-compact' : ''} min-h-0 flex-1 overflow-y-auto pr-2`}
      >
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
