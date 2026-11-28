import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useState,
} from 'react';
import { Extension, type Editor, type Range } from '@tiptap/core';
import { ReactRenderer } from '@tiptap/react';
import Suggestion, {
  type SuggestionKeyDownProps,
  type SuggestionOptions,
  type SuggestionProps,
} from '@tiptap/suggestion';
import {
  AlertOctagon,
  AlertTriangle,
  CheckSquare,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Info,
  Lightbulb,
  List,
  ListChecks,
  ListOrdered,
  Sparkles,
  Table as TableIcon,
  Wand2,
  type LucideIcon,
} from 'lucide-react';
import type { InlineAiAction } from '../../../lib/types';

export interface SlashCommandItem {
  id: string;
  title: string;
  description: string;
  category: 'blocks' | 'ai';
  keywords: string[];
  Icon: LucideIcon;
  command: (ctx: { editor: Editor; range: Range }) => void;
}

export interface SlashMenuHandle {
  onKeyDown: (props: SuggestionKeyDownProps) => boolean;
}

interface SlashMenuListProps {
  items: SlashCommandItem[];
  command: (item: SlashCommandItem) => void;
}

export const SlashMenuList = forwardRef<SlashMenuHandle, SlashMenuListProps>(
  ({ items, command }, ref) => {
    const [selectedIndex, setSelectedIndex] = useState(0);

    useEffect(() => {
      setSelectedIndex(0);
    }, [items]);

    useImperativeHandle(ref, () => ({
      onKeyDown: ({ event }) => {
        if (items.length === 0) return false;
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          setSelectedIndex((prev) => (prev + items.length - 1) % items.length);
          return true;
        }
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setSelectedIndex((prev) => (prev + 1) % items.length);
          return true;
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          const chosen = items[selectedIndex];
          if (chosen) command(chosen);
          return true;
        }
        return false;
      },
    }));

    return (
      <div
        data-testid="slash-command-menu"
        className="w-72 max-h-80 overflow-y-auto rounded-xl border border-strong bg-surface p-1.5 shadow-prism text-ink"
      >
        {items.length === 0 ? (
          <div className="px-3 py-2 text-xs text-ink-muted">
            No matching block or AI command
          </div>
        ) : (
          items.map((item, idx) => {
            const Icon = item.Icon;
            const active = idx === selectedIndex;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`slash-item-${item.id}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  command(item);
                }}
                onMouseEnter={() => setSelectedIndex(idx)}
                className={`w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                  active ? 'bg-elevated text-ink' : 'text-ink-secondary hover:bg-elevated/60'
                }`}
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-subtle bg-canvas">
                  <Icon
                    size={15}
                    strokeWidth={1.5}
                    className={
                      item.category === 'ai' ? 'text-prism-cyan' : 'text-ink'
                    }
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium text-ink">
                    {item.title}
                  </span>
                  <span className="block truncate text-[11px] text-ink-muted">
                    {item.description}
                  </span>
                </span>
              </button>
            );
          })
        )}
      </div>
    );
  },
);

SlashMenuList.displayName = 'SlashMenuList';

export function buildSlashCommandItems(options: {
  onOpenImagePicker: () => void;
  onRunInlineAi: (action: InlineAiAction, contextText: string) => void;
}): SlashCommandItem[] {
  const { onOpenImagePicker, onRunInlineAi } = options;

  return [
    {
      id: 'h1',
      title: 'Heading 1',
      description: 'Large section heading',
      category: 'blocks',
      keywords: ['h1', 'heading', 'title'],
      Icon: Heading1,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).setNode('heading', { level: 1 }).run();
      },
    },
    {
      id: 'h2',
      title: 'Heading 2',
      description: 'Medium subsection heading',
      category: 'blocks',
      keywords: ['h2', 'heading', 'subtitle'],
      Icon: Heading2,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).setNode('heading', { level: 2 }).run();
      },
    },
    {
      id: 'h3',
      title: 'Heading 3',
      description: 'Small topic heading',
      category: 'blocks',
      keywords: ['h3', 'heading'],
      Icon: Heading3,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).setNode('heading', { level: 3 }).run();
      },
    },
    {
      id: 'task-list',
      title: 'Checklist',
      description: 'Interactive to-do checkboxes',
      category: 'blocks',
      keywords: ['todo', 'checklist', 'task', 'checkbox'],
      Icon: CheckSquare,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).toggleTaskList().run();
      },
    },
    {
      id: 'bullet-list',
      title: 'Bullet List',
      description: 'Unordered list items',
      category: 'blocks',
      keywords: ['ul', 'bullet', 'list'],
      Icon: List,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).toggleBulletList().run();
      },
    },
    {
      id: 'ordered-list',
      title: 'Numbered List',
      description: 'Ordered list items',
      category: 'blocks',
      keywords: ['ol', 'numbered', 'ordered', 'list'],
      Icon: ListOrdered,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).toggleOrderedList().run();
      },
    },
    {
      id: 'table',
      title: 'Table',
      description: 'Insert a 3x3 table with header',
      category: 'blocks',
      keywords: ['table', 'grid', 'rows', 'columns'],
      Icon: TableIcon,
      command: ({ editor, range }) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
          .run();
      },
    },
    {
      id: 'code-block',
      title: 'Code Block',
      description: 'Syntax-highlighted code block',
      category: 'blocks',
      keywords: ['code', 'snippet', 'pre', 'lowlight'],
      Icon: Code2,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).toggleCodeBlock().run();
      },
    },
    {
      id: 'callout-info',
      title: 'Callout (Info)',
      description: 'Highlighted info / note callout',
      category: 'blocks',
      keywords: ['callout', 'info', 'note'],
      Icon: Info,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).setCallout({ variant: 'info' }).run();
      },
    },
    {
      id: 'callout-warning',
      title: 'Callout (Warning)',
      description: 'Warning callout box',
      category: 'blocks',
      keywords: ['callout', 'warning', 'alert'],
      Icon: AlertTriangle,
      command: ({ editor, range }) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setCallout({ variant: 'warning' })
          .run();
      },
    },
    {
      id: 'callout-tip',
      title: 'Callout (Tip)',
      description: 'Helpful tip callout box',
      category: 'blocks',
      keywords: ['callout', 'tip', 'hint'],
      Icon: Lightbulb,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).setCallout({ variant: 'tip' }).run();
      },
    },
    {
      id: 'callout-danger',
      title: 'Callout (Danger)',
      description: 'Critical caution callout box',
      category: 'blocks',
      keywords: ['callout', 'danger', 'caution'],
      Icon: AlertOctagon,
      command: ({ editor, range }) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setCallout({ variant: 'danger' })
          .run();
      },
    },
    {
      id: 'image',
      title: 'Image',
      description: 'Insert image by URL or local file',
      category: 'blocks',
      keywords: ['image', 'img', 'picture', 'photo'],
      Icon: ImageIcon,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).run();
        onOpenImagePicker();
      },
    },
    {
      id: 'ai-rewrite',
      title: 'AI: Rewrite',
      description: 'Polish or rephrase current note content',
      category: 'ai',
      keywords: ['ai', 'rewrite', 'polish', 'improve'],
      Icon: Wand2,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).run();
        onRunInlineAi('rewrite', editor.getText());
      },
    },
    {
      id: 'ai-summarize',
      title: 'AI: Summarize',
      description: 'Generate a concise summary of this page',
      category: 'ai',
      keywords: ['ai', 'summarize', 'tldr', 'summary'],
      Icon: Sparkles,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).run();
        onRunInlineAi('summarize', editor.getText());
      },
    },
    {
      id: 'ai-extract-todos',
      title: 'AI: Extract To-Dos',
      description: 'Extract actionable tasks from this page',
      category: 'ai',
      keywords: ['ai', 'extract', 'todos', 'tasks'],
      Icon: ListChecks,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).run();
        onRunInlineAi('extract_todos', editor.getText());
      },
    },
  ];
}

export function createSlashSuggestion(
  getItems: () => SlashCommandItem[],
): Omit<SuggestionOptions<SlashCommandItem>, 'editor'> {
  return {
    char: '/',
    startOfLine: false,
    items: ({ query }) => {
      const q = query.trim().toLowerCase();
      const all = getItems();
      if (!q) return all;
      return all.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.keywords.some((kw) => kw.toLowerCase().includes(q)),
      );
    },
    render: () => {
      let component: ReactRenderer<SlashMenuHandle> | null = null;
      let container: HTMLDivElement | null = null;

      const updatePosition = (props: SuggestionProps<SlashCommandItem>) => {
        if (!container) return;
        const rect = props.clientRect?.();
        const top = rect ? Math.min(window.innerHeight - 330, rect.bottom + 6) : 140;
        const left = rect ? Math.min(window.innerWidth - 300, Math.max(12, rect.left)) : 120;
        container.style.top = `${Math.max(12, top)}px`;
        container.style.left = `${left}px`;
      };

      return {
        onStart: (props) => {
          container = document.createElement('div');
          container.style.position = 'fixed';
          container.style.zIndex = '60';
          document.body.appendChild(container);

          component = new ReactRenderer(SlashMenuList, {
            props: {
              items: props.items,
              command: props.command,
            },
            editor: props.editor,
          });
          container.appendChild(component.element);
          updatePosition(props);
        },

        onUpdate: (props) => {
          component?.updateProps({
            items: props.items,
            command: props.command,
          });
          updatePosition(props);
        },

        onKeyDown: (props) => {
          if (props.event.key === 'Escape') {
            container?.remove();
            container = null;
            component?.destroy();
            component = null;
            return true;
          }
          return component?.ref?.onKeyDown(props) ?? false;
        },

        onExit: () => {
          container?.remove();
          container = null;
          component?.destroy();
          component = null;
        },
      };
    },
  };
}

export const SlashCommand = Extension.create<{
  suggestion: Omit<SuggestionOptions<SlashCommandItem>, 'editor'>;
}>({
  name: 'slashCommand',

  addOptions() {
    return {
      suggestion: {
        char: '/',
        command: ({ editor, range, props }) => {
          props.command({ editor, range });
        },
      },
    };
  },

  addProseMirrorPlugins() {
    return [
      Suggestion({
        editor: this.editor,
        ...this.options.suggestion,
      }),
    ];
  },
});
