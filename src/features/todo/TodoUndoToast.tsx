import { RotateCcw, X } from 'lucide-react';
import { useTodoStore } from '../../stores/useTodoStore';

export function TodoUndoToast() {
  const undoToast = useTodoStore((s) => s.undoToast);
  const undoLastComplete = useTodoStore((s) => s.undoLastComplete);
  const dismissUndoToast = useTodoStore((s) => s.dismissUndoToast);

  if (!undoToast) return null;

  return (
    <div
      role="status"
      data-testid="todo-undo-toast"
      className="fixed bottom-5 left-20 z-40 flex items-center gap-3 rounded-xl border border-strong bg-surface px-3.5 py-2.5 text-xs shadow-2xl"
    >
      <span className="text-ink-secondary max-w-[240px] truncate">
        Completed <span className="font-medium text-ink">&ldquo;{undoToast.title}&rdquo;</span>
      </span>
      <button
        type="button"
        data-testid="todo-undo-btn"
        onClick={() => void undoLastComplete()}
        className="inline-flex items-center gap-1 rounded-md bg-prism-indigo px-2 py-1 text-[11px] font-medium text-white hover:opacity-90"
      >
        <RotateCcw size={11} strokeWidth={1.75} />
        <span>Undo</span>
      </button>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={dismissUndoToast}
        className="text-ink-muted hover:text-ink"
      >
        <X size={13} strokeWidth={1.5} />
      </button>
    </div>
  );
}
