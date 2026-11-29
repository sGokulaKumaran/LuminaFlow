import { useEffect } from 'react';
import { Book, FileText, Folder, RotateCcw, Trash2, X } from 'lucide-react';
import { useNotesStore } from '../../stores/useNotesStore';

export function DeletedNotesModal() {
  const open = useNotesStore((s) => s.deletedNotesModalOpen);
  const deletedNotes = useNotesStore((s) => s.deletedNotes);
  const close = useNotesStore((s) => s.closeDeletedNotesModal);
  const restoreDeletedItem = useNotesStore((s) => s.restoreDeletedItem);
  const requestDeleteConfirmation = useNotesStore(
    (s) => s.requestDeleteConfirmation,
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, close]);

  if (!open) return null;

  const totalCount =
    deletedNotes.notebooks.length +
    deletedNotes.sections.length +
    deletedNotes.pages.length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="deleted-notes-title"
      data-testid="deleted-notes-modal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={close}
    >
      <div
        className="flex max-h-[80vh] w-full max-w-2xl flex-col rounded-2xl border border-strong bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between border-b border-subtle px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Trash2 size={16} strokeWidth={1.75} className="text-ink-muted" />
            <div>
              <h2
                id="deleted-notes-title"
                className="text-sm font-semibold text-ink"
              >
                Deleted Notes
              </h2>
              <p className="text-[11px] text-ink-muted">
                Restore accidentally deleted notebooks, sections, or pages
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {totalCount > 0 && (
              <button
                type="button"
                data-testid="empty-trash-btn"
                onClick={() =>
                  requestDeleteConfirmation({
                    kind: 'trash',
                    id: 'all',
                    title: `${totalCount} deleted item${totalCount === 1 ? '' : 's'}`,
                    permanent: true,
                  })
                }
                className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-400 hover:bg-rose-500/20"
              >
                Empty Trash
              </button>
            )}
            <button
              type="button"
              data-testid="deleted-notes-close-btn"
              aria-label="Close Deleted Notes"
              onClick={close}
              className="rounded-lg p-1 text-ink-muted hover:bg-elevated hover:text-ink"
            >
              <X size={16} strokeWidth={1.5} />
            </button>
          </div>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {totalCount === 0 ? (
            <div className="py-12 text-center text-xs text-ink-muted">
              Deleted Notes is empty.
            </div>
          ) : (
            <>
              {deletedNotes.notebooks.length > 0 && (
                <section className="space-y-1.5">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Notebooks
                  </h3>
                  {deletedNotes.notebooks.map((nb) => (
                    <div
                      key={nb.id}
                      data-testid={`deleted-notebook-${nb.id}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-subtle bg-canvas px-3 py-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Book
                          size={14}
                          strokeWidth={1.75}
                          style={{ color: nb.color }}
                          className="shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-ink">
                            {nb.title}
                          </div>
                          <div className="text-[10px] text-ink-muted">
                            {nb.section_count} section
                            {nb.section_count === 1 ? '' : 's'} &middot;{' '}
                            {nb.page_count} page{nb.page_count === 1 ? '' : 's'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          data-testid={`restore-notebook-${nb.id}`}
                          onClick={() =>
                            void restoreDeletedItem('notebook', nb.id)
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-strong bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:border-prism-cyan"
                        >
                          <RotateCcw size={11} strokeWidth={1.75} />
                          <span>Restore</span>
                        </button>
                        <button
                          type="button"
                          data-testid={`perm-delete-notebook-${nb.id}`}
                          onClick={() =>
                            requestDeleteConfirmation({
                              kind: 'notebook',
                              id: nb.id,
                              title: nb.title,
                              permanent: true,
                            })
                          }
                          className="rounded-lg p-1.5 text-ink-muted hover:bg-elevated hover:text-rose-400"
                          title="Delete Permanently"
                        >
                          <Trash2 size={12} strokeWidth={1.5} />
                        </button>
                      </div>
                    </div>
                  ))}
                </section>
              )}

              {deletedNotes.sections.length > 0 && (
                <section className="space-y-1.5">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Sections
                  </h3>
                  {deletedNotes.sections.map((sec) => (
                    <div
                      key={sec.id}
                      data-testid={`deleted-section-${sec.id}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-subtle bg-canvas px-3 py-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="h-4 w-1 shrink-0 rounded-full"
                          style={{ backgroundColor: sec.color }}
                        />
                        <Folder
                          size={14}
                          strokeWidth={1.5}
                          className="shrink-0 text-ink-muted"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-ink">
                            {sec.title}
                          </div>
                          <div className="text-[10px] text-ink-muted truncate">
                            {sec.notebook_title} &middot; {sec.page_count} page
                            {sec.page_count === 1 ? '' : 's'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          data-testid={`restore-section-${sec.id}`}
                          onClick={() =>
                            void restoreDeletedItem('section', sec.id)
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-strong bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:border-prism-cyan"
                        >
                          <RotateCcw size={11} strokeWidth={1.75} />
                          <span>Restore</span>
                        </button>
                        <button
                          type="button"
                          data-testid={`perm-delete-section-${sec.id}`}
                          onClick={() =>
                            requestDeleteConfirmation({
                              kind: 'section',
                              id: sec.id,
                              title: sec.title,
                              permanent: true,
                            })
                          }
                          className="rounded-lg p-1.5 text-ink-muted hover:bg-elevated hover:text-rose-400"
                          title="Delete Permanently"
                        >
                          <Trash2 size={12} strokeWidth={1.5} />
                        </button>
                      </div>
                    </div>
                  ))}
                </section>
              )}

              {deletedNotes.pages.length > 0 && (
                <section className="space-y-1.5">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Pages
                  </h3>
                  {deletedNotes.pages.map((page) => (
                    <div
                      key={page.id}
                      data-testid={`deleted-page-${page.id}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-subtle bg-canvas px-3 py-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText
                          size={14}
                          strokeWidth={1.5}
                          className="shrink-0 text-ink-muted"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-ink">
                            {page.title || 'Untitled Page'}
                          </div>
                          <div className="text-[10px] text-ink-muted truncate">
                            {page.notebook_title} / {page.section_title}
                            {page.child_count > 0
                              ? ` · +${page.child_count} subpage${page.child_count === 1 ? '' : 's'}`
                              : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          data-testid={`restore-page-${page.id}`}
                          onClick={() =>
                            void restoreDeletedItem('page', page.id)
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-strong bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:border-prism-cyan"
                        >
                          <RotateCcw size={11} strokeWidth={1.75} />
                          <span>Restore</span>
                        </button>
                        <button
                          type="button"
                          data-testid={`perm-delete-page-${page.id}`}
                          onClick={() =>
                            requestDeleteConfirmation({
                              kind: 'page',
                              id: page.id,
                              title: page.title || 'Untitled Page',
                              permanent: true,
                            })
                          }
                          className="rounded-lg p-1.5 text-ink-muted hover:bg-elevated hover:text-rose-400"
                          title="Delete Permanently"
                        >
                          <Trash2 size={12} strokeWidth={1.5} />
                        </button>
                      </div>
                    </div>
                  ))}
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
