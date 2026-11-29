import { useEffect } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { useNotesStore } from '../../stores/useNotesStore';

export function DeleteConfirmModal() {
  const target = useNotesStore((s) => s.deleteConfirmTarget);
  const cancel = useNotesStore((s) => s.cancelDeleteConfirmation);
  const confirm = useNotesStore((s) => s.confirmDelete);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        cancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, cancel]);

  if (!target) return null;

  const kindLabel =
    target.kind === 'notebook'
      ? 'Notebook'
      : target.kind === 'section'
        ? 'Section'
        : target.kind === 'trash'
          ? 'Deleted Notes'
          : 'Page';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-confirm-title"
      data-testid="delete-confirm-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={cancel}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-strong bg-surface p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400">
              <AlertTriangle size={18} strokeWidth={1.75} />
            </div>
            <div>
              <h2
                id="delete-confirm-title"
                className="text-sm font-semibold text-ink"
              >
                {target.permanent
                  ? `Permanently delete ${kindLabel}?`
                  : `Delete ${kindLabel}?`}
              </h2>
              <p className="text-xs text-ink-muted truncate max-w-[260px]">
                {target.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close confirmation"
            onClick={cancel}
            className="rounded-lg p-1 text-ink-muted hover:bg-elevated hover:text-ink"
          >
            <X size={15} strokeWidth={1.5} />
          </button>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-ink-secondary">
          {target.permanent ? (
            <>
              <span className="font-medium text-rose-400">
                This action cannot be undone.
              </span>{' '}
              &ldquo;{target.title}&rdquo; will be permanently erased from your
              database.
            </>
          ) : (
            <>
              &ldquo;{target.title}&rdquo; will be moved to{' '}
              <span className="font-medium text-ink">Deleted Notes</span>, where
              you can restore it anytime.
            </>
          )}
        </p>

        {target.childSummary && (
          <div className="mt-2.5 rounded-lg border border-subtle bg-canvas px-3 py-2 text-[11px] text-ink-secondary">
            Includes {target.childSummary}.
          </div>
        )}

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            data-testid="delete-confirm-cancel"
            onClick={cancel}
            className="rounded-lg border border-strong bg-canvas px-3 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink"
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="delete-confirm-submit"
            onClick={() => void confirm()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500"
          >
            <Trash2 size={13} strokeWidth={1.75} />
            <span>
              {target.permanent ? 'Delete Permanently' : 'Move to Deleted Notes'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
