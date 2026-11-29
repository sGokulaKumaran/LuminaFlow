import { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';

interface NotesShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS = [
  {
    title: 'Pages & Subpages',
    items: [
      { keys: 'Ctrl + N / Alt + N', label: 'New page in current section' },
      { keys: 'Ctrl+Shift+Alt+N / Alt+Shift+N', label: 'New subpage under active page' },
      { keys: 'Ctrl + Alt + ]', label: 'Make subpage (demote)' },
      { keys: 'Ctrl + Alt + [', label: 'Promote subpage' },
      { keys: 'Ctrl + Shift + *', label: 'Collapse / expand subpages' },
      { keys: 'Ctrl + C / Ctrl + V', label: 'Copy / paste sidebar page' },
      { keys: 'Ctrl + Alt + M', label: 'Move or copy page to section/notebook' },
    ],
  },
  {
    title: 'Sections & Navigation',
    items: [
      { keys: 'Ctrl + T / Alt + T', label: 'New section in active notebook' },
      { keys: 'Ctrl + Tab / Alt + ] / [', label: 'Next / previous section' },
      { keys: 'Ctrl + PageDown / PageUp', label: 'Next / previous page' },
    ],
  },
  {
    title: 'Search & Safety',
    items: [
      { keys: 'Ctrl + E', label: 'Search across all notebooks' },
      { keys: 'Delete', label: 'Delete focused item (asks confirmation)' },
    ],
  },
];

export function NotesShortcutsModal({ open, onClose }: NotesShortcutsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="notes-shortcuts-title"
      data-testid="notes-shortcuts-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-strong bg-surface p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-subtle pb-3">
          <div className="flex items-center gap-2">
            <Keyboard size={17} strokeWidth={1.75} className="text-prism-cyan" />
            <h2 id="notes-shortcuts-title" className="text-sm font-semibold text-ink">
              Notes Keyboard Shortcuts (OneNote Style)
            </h2>
          </div>
          <button
            type="button"
            data-testid="notes-shortcuts-close"
            aria-label="Close shortcuts"
            onClick={onClose}
            className="rounded-lg p-1 text-ink-muted hover:bg-elevated hover:text-ink"
          >
            <X size={15} strokeWidth={1.5} />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="space-y-1.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                {group.title}
              </h3>
              <div className="divide-y divide-subtle rounded-xl border border-subtle bg-canvas">
                {group.items.map((item) => (
                  <div
                    key={item.keys}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                  >
                    <span className="text-ink-secondary">{item.label}</span>
                    <kbd className="shrink-0 rounded-md border border-strong bg-surface px-2 py-0.5 font-mono text-[11px] text-ink">
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
