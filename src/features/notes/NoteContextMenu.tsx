import { useEffect, useRef } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ClipboardPaste,
  Copy,
  FilePlus,
  FolderInput,
  FolderPlus,
  Link2,
  Pencil,
  Trash2,
} from 'lucide-react';

export const ONENOTE_COLORS = [
  '#4F46E5', // Indigo
  '#22D3EE', // Cyan
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#EF4444', // Red
  '#EC4899', // Pink
  '#8B5CF6', // Violet
  '#3B82F6', // Blue
];

export type ContextMenuState =
  | {
      kind: 'notebook';
      id: string;
      title: string;
      color: string;
      x: number;
      y: number;
    }
  | {
      kind: 'section';
      id: string;
      notebookId: string;
      title: string;
      color: string;
      x: number;
      y: number;
    }
  | {
      kind: 'page';
      id: string;
      sectionId: string;
      title: string;
      depth: number;
      canMakeSubpage: boolean;
      canPromote: boolean;
      x: number;
      y: number;
    };

interface NoteContextMenuProps {
  menu: ContextMenuState | null;
  onClose: () => void;
  onRename: () => void;
  onColorChange?: (color: string) => void;
  onNewSection?: () => void;
  onNewPage?: () => void;
  onAddSubpage?: () => void;
  onMakeSubpage?: () => void;
  onPromoteSubpage?: () => void;
  onCopyPage?: () => void;
  onCopyLinkToPage?: () => void;
  onPastePage?: () => void;
  canPastePage?: boolean;
  onMoveOrCopyPage?: () => void;
  onDelete: () => void;
}

export function NoteContextMenu({
  menu,
  onClose,
  onRename,
  onColorChange,
  onNewSection,
  onNewPage,
  onAddSubpage,
  onMakeSubpage,
  onPromoteSubpage,
  onCopyPage,
  onCopyLinkToPage,
  onPastePage,
  canPastePage,
  onMoveOrCopyPage,
  onDelete,
}: NoteContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const handleOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const clampedLeft = Math.min(menu.x, Math.max(8, window.innerWidth - 210));
  const clampedTop = Math.min(menu.y, Math.max(8, window.innerHeight - 260));

  return (
    <div
      ref={ref}
      role="menu"
      data-testid="note-context-menu"
      style={{ left: `${clampedLeft}px`, top: `${clampedTop}px` }}
      className="fixed z-50 w-48 rounded-xl border border-strong bg-surface p-1.5 shadow-2xl text-xs"
    >
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onRename();
          onClose();
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-ink-secondary hover:bg-elevated hover:text-ink"
      >
        <Pencil size={13} strokeWidth={1.5} />
        <span>Rename</span>
      </button>

      {menu.kind === 'notebook' && onNewSection && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onNewSection();
            onClose();
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-ink-secondary hover:bg-elevated hover:text-ink"
        >
          <FolderPlus size={13} strokeWidth={1.5} />
          <span>New Section</span>
        </button>
      )}

      {menu.kind === 'section' && onNewPage && (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onNewPage();
              onClose();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-ink-secondary hover:bg-elevated hover:text-ink"
          >
            <FilePlus size={13} strokeWidth={1.5} />
            <span>New Page</span>
          </button>
          {canPastePage && onPastePage && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onPastePage();
                onClose();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-ink-secondary hover:bg-elevated hover:text-ink"
            >
              <ClipboardPaste size={13} strokeWidth={1.5} />
              <span>Paste Page</span>
            </button>
          )}
        </>
      )}

      {menu.kind === 'page' && (
        <>
          {menu.depth < 2 && onAddSubpage && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onAddSubpage();
                onClose();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-ink-secondary hover:bg-elevated hover:text-ink"
            >
              <FilePlus size={13} strokeWidth={1.5} />
              <span>Add Subpage</span>
            </button>
          )}
          {menu.canMakeSubpage && menu.depth < 2 && onMakeSubpage && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onMakeSubpage();
                onClose();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-ink-secondary hover:bg-elevated hover:text-ink"
            >
              <ArrowRight size={13} strokeWidth={1.5} />
              <span>Make Subpage</span>
            </button>
          )}
          {menu.canPromote && onPromoteSubpage && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onPromoteSubpage();
                onClose();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-ink-secondary hover:bg-elevated hover:text-ink"
            >
              <ArrowLeft size={13} strokeWidth={1.5} />
              <span>Promote Subpage</span>
            </button>
          )}
          {onCopyPage && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onCopyPage();
                onClose();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-ink-secondary hover:bg-elevated hover:text-ink"
            >
              <Copy size={13} strokeWidth={1.5} />
              <span>Copy Page</span>
            </button>
          )}
          {onCopyLinkToPage && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onCopyLinkToPage();
                onClose();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-ink-secondary hover:bg-elevated hover:text-ink"
            >
              <Link2 size={13} strokeWidth={1.5} />
              <span>Copy Link to Page</span>
            </button>
          )}
          {onMoveOrCopyPage && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onMoveOrCopyPage();
                onClose();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-ink-secondary hover:bg-elevated hover:text-ink"
            >
              <FolderInput size={13} strokeWidth={1.5} />
              <span>Move or Copy...</span>
            </button>
          )}
        </>
      )}

      {(menu.kind === 'notebook' || menu.kind === 'section') && onColorChange && (
        <div className="my-1 border-t border-subtle pt-1.5 px-2 pb-1">
          <span className="block text-[10px] font-medium uppercase tracking-wider text-ink-muted mb-1.5">
            Color
          </span>
          <div className="flex flex-wrap gap-1.5">
            {ONENOTE_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={`Color ${color}`}
                onClick={() => {
                  onColorChange(color);
                  onClose();
                }}
                className={`h-4 w-4 rounded-full border transition-transform hover:scale-110 ${
                  menu.color === color ? 'border-white ring-1 ring-white/50' : 'border-transparent'
                }`}
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
        </div>
      )}

      <div className="my-1 border-t border-subtle" />
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onDelete();
          onClose();
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-rose-400 hover:bg-rose-500/10"
      >
        <Trash2 size={13} strokeWidth={1.5} />
        <span>Delete</span>
      </button>
    </div>
  );
}
