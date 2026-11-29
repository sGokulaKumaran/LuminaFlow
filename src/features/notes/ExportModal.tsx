import { useEffect, useState } from 'react';
import { Check, Copy, Download, FileCode2, FileText, X } from 'lucide-react';
import { isTauriRuntime } from '../../lib/tauri';
import type { ExportFormat, ExportScope } from '../../lib/types';
import { useNotesStore } from '../../stores/useNotesStore';

export function ExportModal() {
  const open = useNotesStore((s) => s.exportModalOpen);
  const closeModal = useNotesStore((s) => s.closeExportModal);
  const activeNotebookId = useNotesStore((s) => s.activeNotebookId);
  const activeSectionId = useNotesStore((s) => s.activeSectionId);
  const activePageId = useNotesStore((s) => s.activePageId);
  const activePage = useNotesStore((s) => s.activePage);
  const exportNotes = useNotesStore((s) => s.exportNotes);

  const [scope, setScope] = useState<ExportScope>('page');
  const [format, setFormat] = useState<ExportFormat>('markdown');
  const [preview, setPreview] = useState('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const targetId =
    scope === 'page'
      ? activePageId
      : scope === 'section'
        ? activeSectionId
        : activeNotebookId;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, closeModal]);

  useEffect(() => {
    if (!open || !targetId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSavedNotice(null);
    void exportNotes(scope, targetId, format)
      .then((res) => {
        if (!cancelled) {
          setPreview(res.content);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, scope, format, targetId, exportNotes]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(preview);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard unavailable');
    }
  };

  const handleSaveFile = async () => {
    if (!targetId) return;
    const ext = format === 'markdown' ? 'md' : 'json';
    const baseName = (activePage?.title ?? `luminaflow-${scope}`)
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'luminaflow-export';

    if (isTauriRuntime()) {
      try {
        const { save } = await import('@tauri-apps/plugin-dialog');
        const destPath = await save({
          defaultPath: `${baseName}.${ext}`,
          filters: [
            {
              name: format === 'markdown' ? 'Markdown' : 'JSON',
              extensions: [ext],
            },
          ],
        });
        if (!destPath) return;
        const res = await exportNotes(scope, targetId, format, destPath);
        setSavedNotice(`Saved to ${res.saved_path ?? destPath}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
      return;
    }

    const blob = new Blob([preview], {
      type: format === 'markdown' ? 'text/markdown;charset=utf-8' : 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${baseName}.${ext}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setSavedNotice(`Downloaded ${baseName}.${ext}`);
  };

  return (
    <div
      data-testid="export-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeModal();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-strong bg-surface shadow-prism">
        <header className="flex items-center justify-between border-b border-subtle px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Download size={17} strokeWidth={1.5} className="text-prism-cyan" />
            <h2 className="text-sm font-semibold text-ink">Export Notes</h2>
          </div>
          <button
            type="button"
            data-testid="export-close-btn"
            onClick={closeModal}
            className="rounded-lg p-1 text-ink-muted hover:bg-elevated hover:text-ink"
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-subtle px-5 py-3">
          <div className="flex items-center gap-1.5" role="group" aria-label="Export Scope">
            {(['page', 'section', 'notebook'] as ExportScope[]).map((item) => {
              const disabled =
                (item === 'page' && !activePageId) ||
                (item === 'section' && !activeSectionId) ||
                (item === 'notebook' && !activeNotebookId);
              return (
                <button
                  key={item}
                  type="button"
                  disabled={disabled}
                  data-testid={`export-scope-${item}`}
                  onClick={() => setScope(item)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                    scope === item
                      ? 'bg-prism-indigo text-white'
                      : 'border border-subtle bg-canvas text-ink-secondary hover:text-ink disabled:opacity-40'
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5" role="group" aria-label="Export Format">
            <button
              type="button"
              data-testid="export-format-markdown"
              onClick={() => setFormat('markdown')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                format === 'markdown'
                  ? 'bg-prism-indigo text-white'
                  : 'border border-subtle bg-canvas text-ink-secondary hover:text-ink'
              }`}
            >
              <FileText size={13} strokeWidth={1.5} />
              <span>Markdown</span>
            </button>
            <button
              type="button"
              data-testid="export-format-json"
              onClick={() => setFormat('json')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                format === 'json'
                  ? 'bg-prism-indigo text-white'
                  : 'border border-subtle bg-canvas text-ink-secondary hover:text-ink'
              }`}
            >
              <FileCode2 size={13} strokeWidth={1.5} />
              <span>JSON</span>
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {error && (
            <div className="mb-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}
          {savedNotice && (
            <div
              data-testid="export-saved-notice"
              className="mb-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300"
            >
              {savedNotice}
            </div>
          )}
          <pre
            data-testid="export-preview"
            className="min-h-[220px] whitespace-pre-wrap break-words rounded-xl border border-subtle bg-canvas p-4 font-mono text-xs text-ink"
          >
            {loading ? 'Generating export preview...' : preview}
          </pre>
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-subtle px-5 py-3">
          <button
            type="button"
            data-testid="export-copy-btn"
            onClick={() => void handleCopy()}
            disabled={!preview}
            className="inline-flex items-center gap-1.5 rounded-lg border border-strong bg-elevated px-3 py-1.5 text-xs font-medium text-ink hover:border-prism-cyan disabled:opacity-40"
          >
            {copied ? (
              <Check size={14} strokeWidth={1.5} className="text-emerald-400" />
            ) : (
              <Copy size={14} strokeWidth={1.5} />
            )}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            data-testid="export-save-btn"
            onClick={() => void handleSaveFile()}
            disabled={!preview || !targetId}
            className="inline-flex items-center gap-1.5 rounded-lg bg-prism-indigo px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-40"
          >
            <Download size={14} strokeWidth={1.5} />
            <span>Save File</span>
          </button>
        </footer>
      </div>
    </div>
  );
}
