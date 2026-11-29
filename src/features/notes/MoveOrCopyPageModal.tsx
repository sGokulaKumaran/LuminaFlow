import { useEffect, useState } from 'react';
import { Book, Copy, FolderInput, X } from 'lucide-react';
import { useNotesStore } from '../../stores/useNotesStore';

export function MoveOrCopyPageModal() {
  const target = useNotesStore((s) => s.moveOrCopyTarget);
  const notebooks = useNotesStore((s) => s.notebooks);
  const sectionsByNotebook = useNotesStore((s) => s.sectionsByNotebook);
  const activeSectionId = useNotesStore((s) => s.activeSectionId);
  const close = useNotesStore((s) => s.closeMoveOrCopyModal);
  const movePage = useNotesStore((s) => s.movePage);
  const pastePage = useNotesStore((s) => s.pastePage);
  const copyPage = useNotesStore((s) => s.copyPage);

  const [selectedSectionId, setSelectedSectionId] = useState<string>('');

  useEffect(() => {
    if (target) {
      setSelectedSectionId(activeSectionId ?? '');
    }
  }, [target, activeSectionId]);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, close]);

  if (!target) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="move-copy-page-title"
      data-testid="move-copy-page-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={close}
    >
      <div
        className="flex max-h-[75vh] w-full max-w-md flex-col rounded-2xl border border-strong bg-surface p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-subtle pb-3">
          <div>
            <h2
              id="move-copy-page-title"
              className="text-sm font-semibold text-ink"
            >
              Move or Copy Page
            </h2>
            <p className="text-[11px] text-ink-muted truncate max-w-[280px]">
              {target.title}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={close}
            className="rounded-lg p-1 text-ink-muted hover:bg-elevated hover:text-ink"
          >
            <X size={15} strokeWidth={1.5} />
          </button>
        </div>

        <div className="my-3 flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
          {notebooks.map((nb) => {
            const secs = sectionsByNotebook[nb.id] ?? [];
            return (
              <div key={nb.id} className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <Book size={13} style={{ color: nb.color }} />
                  <span className="truncate">{nb.title}</span>
                </div>
                <div className="ml-4 space-y-0.5 border-l border-subtle pl-2">
                  {secs.map((sec) => {
                    const selected = sec.id === selectedSectionId;
                    return (
                      <button
                        key={sec.id}
                        type="button"
                        data-testid={`move-copy-target-${sec.id}`}
                        onClick={() => setSelectedSectionId(sec.id)}
                        className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${
                          selected
                            ? 'bg-prism-indigo text-white font-medium'
                            : 'text-ink-secondary hover:bg-elevated hover:text-ink'
                        }`}
                      >
                        <span
                          className="h-3 w-1 rounded-full shrink-0"
                          style={{ backgroundColor: sec.color }}
                        />
                        <span className="truncate">{sec.title}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-subtle pt-3">
          <button
            type="button"
            onClick={close}
            className="rounded-lg border border-strong bg-canvas px-3 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink"
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="move-copy-copy-btn"
            disabled={!selectedSectionId}
            onClick={async () => {
              copyPage(target.pageId);
              await pastePage(selectedSectionId);
              close();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-strong bg-elevated px-3 py-1.5 text-xs font-medium text-ink hover:border-prism-cyan disabled:opacity-40"
          >
            <Copy size={12} />
            <span>Copy</span>
          </button>
          <button
            type="button"
            data-testid="move-copy-move-btn"
            disabled={!selectedSectionId || selectedSectionId === activeSectionId}
            onClick={async () => {
              await movePage(target.pageId, selectedSectionId);
              close();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-prism-indigo px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-40"
          >
            <FolderInput size={12} />
            <span>Move</span>
          </button>
        </div>
      </div>
    </div>
  );
}
