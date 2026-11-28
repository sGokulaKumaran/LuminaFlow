import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  Book,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FilePlus,
  FileText,
  FolderPlus,
  Hash,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { PageSummaryDto } from '../../lib/types';
import { useNotesStore } from '../../stores/useNotesStore';
import { ExportModal } from './ExportModal';
import { TipTapEditor } from './TipTapEditor';

interface PageTreeNode {
  page: PageSummaryDto;
  children: PageTreeNode[];
}

function buildPageTree(pages: PageSummaryDto[]): PageTreeNode[] {
  const map = new Map<string, PageTreeNode>();
  for (const page of pages) {
    map.set(page.id, { page, children: [] });
  }
  const roots: PageTreeNode[] = [];
  for (const page of pages) {
    const node = map.get(page.id)!;
    if (page.parent_page_id && map.has(page.parent_page_id)) {
      map.get(page.parent_page_id)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

function renderHighlightedSnippet(snippet: string) {
  if (!snippet) return null;
  const parts = snippet.split(/(\[[^\]]+\])/g);
  return parts.map((part, idx) => {
    if (part.startsWith('[') && part.endsWith(']') && part.length > 2) {
      return (
        <mark
          key={idx}
          className="rounded bg-prism-cyan/20 px-0.5 text-prism-cyan font-medium"
        >
          {part.slice(1, -1)}
        </mark>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function NotesWorkspace() {
  const notebooks = useNotesStore((s) => s.notebooks);
  const sectionsByNotebook = useNotesStore((s) => s.sectionsByNotebook);
  const pagesBySection = useNotesStore((s) => s.pagesBySection);
  const expandedPageIds = useNotesStore((s) => s.expandedPageIds);
  const activeNotebookId = useNotesStore((s) => s.activeNotebookId);
  const activeSectionId = useNotesStore((s) => s.activeSectionId);
  const activePageId = useNotesStore((s) => s.activePageId);
  const activePage = useNotesStore((s) => s.activePage);
  const allTags = useNotesStore((s) => s.allTags);
  const activeTagFilter = useNotesStore((s) => s.activeTagFilter);
  const searchQuery = useNotesStore((s) => s.searchQuery);
  const searchResults = useNotesStore((s) => s.searchResults);
  const isSearching = useNotesStore((s) => s.isSearching);
  const hydrated = useNotesStore((s) => s.hydrated);
  const saveStatus = useNotesStore((s) => s.saveStatus);
  const inlineAiNotice = useNotesStore((s) => s.inlineAiNotice);

  const hydrateNotes = useNotesStore((s) => s.hydrateNotes);
  const selectNotebook = useNotesStore((s) => s.selectNotebook);
  const selectSection = useNotesStore((s) => s.selectSection);
  const selectPage = useNotesStore((s) => s.selectPage);
  const createNotebook = useNotesStore((s) => s.createNotebook);
  const renameNotebook = useNotesStore((s) => s.renameNotebook);
  const deleteNotebook = useNotesStore((s) => s.deleteNotebook);
  const createSection = useNotesStore((s) => s.createSection);
  const deleteSection = useNotesStore((s) => s.deleteSection);
  const createPage = useNotesStore((s) => s.createPage);
  const deletePage = useNotesStore((s) => s.deletePage);
  const togglePageExpanded = useNotesStore((s) => s.togglePageExpanded);
  const updateActivePageTitle = useNotesStore((s) => s.updateActivePageTitle);
  const schedulePageSave = useNotesStore((s) => s.schedulePageSave);
  const setPageTags = useNotesStore((s) => s.setPageTags);
  const setTagFilter = useNotesStore((s) => s.setTagFilter);
  const setSearchQuery = useNotesStore((s) => s.setSearchQuery);
  const executeSearch = useNotesStore((s) => s.executeSearch);
  const triggerInlineAiAction = useNotesStore((s) => s.triggerInlineAiAction);
  const dismissInlineAiNotice = useNotesStore((s) => s.dismissInlineAiNotice);
  const openExportModal = useNotesStore((s) => s.openExportModal);

  const [creatingNotebook, setCreatingNotebook] = useState(false);
  const [newNotebookTitle, setNewNotebookTitle] = useState('');
  const [renamingNotebookId, setRenamingNotebookId] = useState<string | null>(null);
  const [renameNotebookTitle, setRenameNotebookTitle] = useState('');

  const [creatingSection, setCreatingSection] = useState(false);
  const [newSectionTitle, setNewSectionTitle] = useState('');

  const [tagInput, setTagInput] = useState('');
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!hydrated) {
      void hydrateNotes();
    }
  }, [hydrated, hydrateNotes]);

  useEffect(() => {
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
      void useNotesStore.getState().flushPendingSave();
    };
  }, []);

  const sections = activeNotebookId
    ? sectionsByNotebook[activeNotebookId] ?? []
    : [];
  const pages = activeSectionId ? pagesBySection[activeSectionId] ?? [] : [];
  const pageTree = useMemo(() => buildPageTree(pages), [pages]);

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      void executeSearch(value);
    }, 200);
  };

  const handleCreateNotebookSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newNotebookTitle.trim();
    if (!trimmed) return;
    await createNotebook(trimmed);
    setNewNotebookTitle('');
    setCreatingNotebook(false);
  };

  const handleRenameNotebookSubmit = async (e: FormEvent, id: string) => {
    e.preventDefault();
    const trimmed = renameNotebookTitle.trim();
    if (!trimmed) return;
    await renameNotebook(id, trimmed);
    setRenamingNotebookId(null);
    setRenameNotebookTitle('');
  };

  const handleCreateSectionSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newSectionTitle.trim();
    if (!trimmed || !activeNotebookId) return;
    await createSection(activeNotebookId, trimmed);
    setNewSectionTitle('');
    setCreatingSection(false);
  };

  const handleAddTag = async () => {
    if (!activePage) return;
    const trimmed = tagInput.trim().replace(/^#+/, '');
    if (!trimmed) return;
    await setPageTags(activePage.id, [...activePage.tags, trimmed]);
    setTagInput('');
  };

  const handleTagInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      void handleAddTag();
    }
  };

  const handleRemoveTag = async (tagToRemove: string) => {
    if (!activePage) return;
    await setPageTags(
      activePage.id,
      activePage.tags.filter((t) => t !== tagToRemove),
    );
  };

  const renderPageNode = (node: PageTreeNode, depth = 0) => {
    const { page, children } = node;
    const isActive = page.id === activePageId;
    const hasChildren = children.length > 0;
    const isExpanded = Boolean(expandedPageIds[page.id]);

    return (
      <div key={page.id}>
        <div
          data-testid={`page-item-${page.id}`}
          style={{ paddingLeft: `${depth * 14 + 6}px` }}
          className={`group flex items-center gap-1 rounded-lg py-1.5 pr-1.5 text-xs transition-colors ${
            isActive
              ? 'bg-elevated text-ink font-medium border border-strong'
              : 'text-ink-secondary hover:bg-elevated/60 hover:text-ink border border-transparent'
          }`}
        >
          {hasChildren ? (
            <button
              type="button"
              data-testid={`page-toggle-${page.id}`}
              aria-label={isExpanded ? 'Collapse subpages' : 'Expand subpages'}
              onClick={(e) => {
                e.stopPropagation();
                togglePageExpanded(page.id);
              }}
              className="flex h-4 w-4 shrink-0 items-center justify-center rounded text-ink-muted hover:text-ink"
            >
              {isExpanded ? (
                <ChevronDown size={13} strokeWidth={1.5} />
              ) : (
                <ChevronRight size={13} strokeWidth={1.5} />
              )}
            </button>
          ) : (
            <span className="w-4 shrink-0 flex items-center justify-center">
              <FileText size={12} strokeWidth={1.5} className="text-ink-muted" />
            </span>
          )}

          <button
            type="button"
            onClick={() => void selectPage(page.id)}
            className="min-w-0 flex-1 truncate text-left"
          >
            {page.title || 'Untitled Page'}
          </button>

          <button
            type="button"
            title="Add Subpage"
            data-testid={`create-subpage-${page.id}`}
            onClick={(e) => {
              e.stopPropagation();
              void createPage(page.section_id, page.id, 'Subpage');
            }}
            className="opacity-70 group-hover:opacity-100 rounded p-0.5 text-ink-muted hover:bg-surface hover:text-prism-cyan"
          >
            <Plus size={12} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            title="Delete Page"
            data-testid={`delete-page-${page.id}`}
            onClick={(e) => {
              e.stopPropagation();
              void deletePage(page.id);
            }}
            className="opacity-70 group-hover:opacity-100 rounded p-0.5 text-ink-muted hover:bg-surface hover:text-rose-400"
          >
            <Trash2 size={12} strokeWidth={1.5} />
          </button>
        </div>

        {hasChildren && isExpanded && (
          <div className="mt-0.5 space-y-0.5">
            {children.map((child) => renderPageNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const showingSearchResults =
    searchQuery.trim().length > 0 || activeTagFilter !== null;

  return (
    <div
      data-testid="notes-workspace"
      className="flex h-full min-h-0 w-full overflow-hidden"
    >
      {/* Pane 1: Notebooks & Tags Sidebar */}
      <aside className="flex w-52 shrink-0 flex-col min-h-0 border-r border-subtle bg-surface">
        <div className="flex items-center justify-between px-3 py-3 border-b border-subtle">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Notebooks
          </span>
          <button
            type="button"
            title="New Notebook"
            data-testid="create-notebook-btn"
            onClick={() => setCreatingNotebook((prev) => !prev)}
            className="rounded-md p-1 text-ink-secondary hover:bg-elevated hover:text-ink"
          >
            <Plus size={14} strokeWidth={1.5} />
          </button>
        </div>

        {creatingNotebook && (
          <form
            onSubmit={(e) => void handleCreateNotebookSubmit(e)}
            className="border-b border-subtle p-2 flex items-center gap-1"
          >
            <input
              type="text"
              autoFocus
              data-testid="new-notebook-input"
              value={newNotebookTitle}
              onChange={(e) => setNewNotebookTitle(e.target.value)}
              placeholder="Notebook name..."
              className="min-w-0 flex-1 rounded-md border border-strong bg-canvas px-2 py-1 text-xs text-ink placeholder:text-ink-muted focus:border-prism-cyan focus:outline-none"
            />
            <button
              type="submit"
              data-testid="new-notebook-submit"
              className="rounded-md bg-prism-indigo p-1 text-white"
            >
              <Check size={13} strokeWidth={1.5} />
            </button>
          </form>
        )}

        <div
          data-testid="notebooks-list"
          className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1"
        >
          {notebooks.map((nb) => {
            const active = nb.id === activeNotebookId;
            if (renamingNotebookId === nb.id) {
              return (
                <form
                  key={nb.id}
                  onSubmit={(e) => void handleRenameNotebookSubmit(e, nb.id)}
                  className="flex items-center gap-1 px-1 py-0.5"
                >
                  <input
                    type="text"
                    autoFocus
                    value={renameNotebookTitle}
                    onChange={(e) => setRenameNotebookTitle(e.target.value)}
                    className="min-w-0 flex-1 rounded border border-prism-cyan bg-canvas px-1.5 py-0.5 text-xs text-ink focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded bg-prism-indigo p-0.5 text-white"
                  >
                    <Check size={12} strokeWidth={1.5} />
                  </button>
                </form>
              );
            }
            return (
              <div
                key={nb.id}
                data-testid={`notebook-item-${nb.id}`}
                className={`group flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors ${
                  active
                    ? 'bg-elevated text-ink font-medium'
                    : 'text-ink-secondary hover:bg-elevated/60 hover:text-ink'
                }`}
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: nb.color }}
                />
                <Book size={14} strokeWidth={1.5} className="shrink-0" />
                <button
                  type="button"
                  onClick={() => void selectNotebook(nb.id)}
                  className="min-w-0 flex-1 truncate text-left"
                >
                  {nb.title}
                </button>
                <button
                  type="button"
                  title="Rename Notebook"
                  data-testid={`rename-notebook-${nb.id}`}
                  onClick={() => {
                    setRenamingNotebookId(nb.id);
                    setRenameNotebookTitle(nb.title);
                  }}
                  className="opacity-0 group-hover:opacity-100 rounded p-0.5 text-ink-muted hover:text-ink"
                >
                  <Pencil size={11} strokeWidth={1.5} />
                </button>
                {notebooks.length > 1 && (
                  <button
                    type="button"
                    title="Delete Notebook"
                    data-testid={`delete-notebook-${nb.id}`}
                    onClick={() => void deleteNotebook(nb.id)}
                    className="opacity-0 group-hover:opacity-100 rounded p-0.5 text-ink-muted hover:text-rose-400"
                  >
                    <Trash2 size={11} strokeWidth={1.5} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Tags Filter */}
        <div className="border-t border-subtle p-2.5">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Tags
            </span>
            {activeTagFilter && (
              <button
                type="button"
                data-testid="clear-tag-filter-btn"
                onClick={() => void setTagFilter(null)}
                className="text-[11px] text-prism-cyan hover:underline"
              >
                Clear
              </button>
            )}
          </div>
          <div
            data-testid="tags-filter-list"
            className="flex flex-wrap gap-1 max-h-28 overflow-y-auto"
          >
            {allTags.length === 0 ? (
              <span className="text-[11px] text-ink-muted">No tags yet</span>
            ) : (
              allTags.map((tag) => {
                const selected = activeTagFilter === tag.name;
                return (
                  <button
                    key={tag.id}
                    type="button"
                    data-testid={`tag-filter-${tag.name}`}
                    onClick={() => void setTagFilter(tag.name)}
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] transition-colors ${
                      selected
                        ? 'bg-prism-indigo text-white'
                        : 'border border-subtle bg-canvas text-ink-secondary hover:text-ink'
                    }`}
                  >
                    <Hash size={10} strokeWidth={1.5} />
                    <span>{tag.name}</span>
                    <span className="opacity-65">{tag.page_count}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </aside>

      {/* Pane 2: Sections, FTS5 Search & Collapsible Page Tree */}
      <aside className="flex w-64 shrink-0 flex-col min-h-0 border-r border-subtle bg-canvas">
        {/* Search Bar */}
        <div className="border-b border-subtle p-2.5">
          <div className="relative flex items-center">
            <Search
              size={14}
              strokeWidth={1.5}
              className="pointer-events-none absolute left-2.5 text-ink-muted"
            />
            <input
              type="text"
              data-testid="notes-search-input"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Search notes (FTS5)..."
              className="w-full rounded-lg border border-subtle bg-surface py-1.5 pl-8 pr-7 text-xs text-ink placeholder:text-ink-muted focus:border-prism-cyan focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                data-testid="notes-search-clear"
                aria-label="Clear search"
                onClick={() => {
                  setSearchQuery('');
                  void executeSearch('');
                }}
                className="absolute right-2 text-ink-muted hover:text-ink"
              >
                <X size={13} strokeWidth={1.5} />
              </button>
            )}
          </div>
        </div>

        {showingSearchResults ? (
          <div
            data-testid="notes-search-results"
            className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1.5"
          >
            <div className="px-1 text-[11px] font-medium text-ink-muted">
              {isSearching
                ? 'Searching...'
                : `${searchResults.length} result${searchResults.length === 1 ? '' : 's'}`}
              {activeTagFilter ? ` for #${activeTagFilter}` : ''}
            </div>
            {searchResults.map((res) => (
              <button
                key={res.page_id}
                type="button"
                data-testid={`search-result-${res.page_id}`}
                onClick={() =>
                  void selectPage(res.page_id, {
                    notebookId: res.notebook_id,
                    sectionId: res.section_id,
                  })
                }
                className={`w-full rounded-xl border p-2.5 text-left transition-colors ${
                  res.page_id === activePageId
                    ? 'border-prism-cyan bg-elevated'
                    : 'border-subtle bg-surface hover:border-strong'
                }`}
              >
                <div className="text-[10px] text-ink-muted truncate">
                  {res.notebook_title} / {res.section_title}
                </div>
                <div className="mt-0.5 text-xs font-semibold text-ink truncate">
                  {res.title}
                </div>
                {res.snippet && (
                  <p className="mt-1 line-clamp-2 text-[11px] text-ink-secondary">
                    {renderHighlightedSnippet(res.snippet)}
                  </p>
                )}
              </button>
            ))}
          </div>
        ) : (
          <>
            {/* Sections */}
            <div className="border-b border-subtle p-2.5">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Sections
                </span>
                <button
                  type="button"
                  title="New Section"
                  data-testid="create-section-btn"
                  disabled={!activeNotebookId}
                  onClick={() => setCreatingSection((prev) => !prev)}
                  className="rounded-md p-1 text-ink-secondary hover:bg-elevated hover:text-ink disabled:opacity-40"
                >
                  <FolderPlus size={14} strokeWidth={1.5} />
                </button>
              </div>

              {creatingSection && (
                <form
                  onSubmit={(e) => void handleCreateSectionSubmit(e)}
                  className="mb-2 flex items-center gap-1"
                >
                  <input
                    type="text"
                    autoFocus
                    data-testid="new-section-input"
                    value={newSectionTitle}
                    onChange={(e) => setNewSectionTitle(e.target.value)}
                    placeholder="Section name..."
                    className="min-w-0 flex-1 rounded-md border border-strong bg-surface px-2 py-1 text-xs text-ink placeholder:text-ink-muted focus:border-prism-cyan focus:outline-none"
                  />
                  <button
                    type="submit"
                    data-testid="new-section-submit"
                    className="rounded-md bg-prism-indigo p-1 text-white"
                  >
                    <Check size={13} strokeWidth={1.5} />
                  </button>
                </form>
              )}

              <div
                data-testid="sections-list"
                className="flex flex-wrap gap-1 max-h-24 overflow-y-auto"
              >
                {sections.map((sec) => {
                  const active = sec.id === activeSectionId;
                  return (
                    <div
                      key={sec.id}
                      data-testid={`section-item-${sec.id}`}
                      className={`group inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs transition-colors ${
                        active
                          ? 'bg-prism-indigo/20 border border-prism-indigo/50 text-ink font-medium'
                          : 'border border-subtle bg-surface text-ink-secondary hover:text-ink'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void selectSection(sec.id)}
                        className="truncate max-w-[130px]"
                      >
                        {sec.title}
                      </button>
                      {sections.length > 1 && (
                        <button
                          type="button"
                          title="Delete Section"
                          data-testid={`delete-section-${sec.id}`}
                          onClick={() => void deleteSection(sec.id)}
                          className="opacity-0 group-hover:opacity-100 text-ink-muted hover:text-rose-400"
                        >
                          <X size={11} strokeWidth={1.5} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Collapsible Pages & Subpages Tree */}
            <div className="flex items-center justify-between px-3 py-2 border-b border-subtle">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Pages
              </span>
              <button
                type="button"
                title="New Page"
                data-testid="create-page-btn"
                disabled={!activeSectionId}
                onClick={() =>
                  activeSectionId &&
                  void createPage(activeSectionId, null, 'Untitled Page')
                }
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-ink-secondary hover:bg-elevated hover:text-ink disabled:opacity-40"
              >
                <FilePlus size={13} strokeWidth={1.5} />
                <span>New</span>
              </button>
            </div>

            <div
              data-testid="pages-tree"
              className="flex-1 min-h-0 overflow-y-auto p-2 space-y-0.5"
            >
              {pageTree.length === 0 ? (
                <div className="px-2 py-4 text-center text-xs text-ink-muted">
                  No pages in this section
                </div>
              ) : (
                pageTree.map((node) => renderPageNode(node, 0))
              )}
            </div>
          </>
        )}
      </aside>

      {/* Pane 3: Active Page Header & TipTap Editor */}
      <div className="flex min-w-0 flex-1 flex-col min-h-0 bg-canvas p-5">
        {activePage ? (
          <>
            <header className="mb-3 space-y-2 border-b border-subtle pb-3">
              <div className="flex items-center justify-between gap-3">
                <input
                  type="text"
                  data-testid="page-title-input"
                  value={activePage.title}
                  onChange={(e) => updateActivePageTitle(e.target.value)}
                  placeholder="Untitled Page"
                  className="min-w-0 flex-1 bg-transparent text-xl font-bold tracking-tight text-ink placeholder:text-ink-muted focus:outline-none"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    data-testid="page-save-status"
                    className="text-[11px] text-ink-muted"
                  >
                    {saveStatus === 'saving'
                      ? 'Saving...'
                      : saveStatus === 'saved'
                        ? 'Saved'
                        : saveStatus === 'error'
                          ? 'Save failed'
                          : ''}
                  </span>
                  <button
                    type="button"
                    data-testid="open-export-modal-btn"
                    onClick={() => void openExportModal()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-strong bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:border-prism-cyan transition-colors"
                  >
                    <Download size={13} strokeWidth={1.5} />
                    <span>Export</span>
                  </button>
                </div>
              </div>

              {/* Page Tags Chip Editor */}
              <div
                data-testid="page-tags-editor"
                className="flex flex-wrap items-center gap-1.5"
              >
                {activePage.tags.map((tag) => (
                  <span
                    key={tag}
                    data-testid={`page-tag-chip-${tag}`}
                    className="inline-flex items-center gap-1 rounded-full border border-subtle bg-surface px-2 py-0.5 text-[11px] text-ink-secondary"
                  >
                    <Hash size={10} strokeWidth={1.5} className="text-prism-cyan" />
                    <span>{tag}</span>
                    <button
                      type="button"
                      data-testid={`remove-page-tag-${tag}`}
                      aria-label={`Remove tag ${tag}`}
                      onClick={() => void handleRemoveTag(tag)}
                      className="text-ink-muted hover:text-rose-400"
                    >
                      <X size={11} strokeWidth={1.5} />
                    </button>
                  </span>
                ))}
                <div className="inline-flex items-center gap-1">
                  <input
                    type="text"
                    data-testid="page-tag-input"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={handleTagInputKeyDown}
                    placeholder="+ Add tag..."
                    className="w-28 rounded-full border border-subtle bg-surface px-2.5 py-0.5 text-[11px] text-ink placeholder:text-ink-muted focus:border-prism-cyan focus:outline-none"
                  />
                  {tagInput.trim() && (
                    <button
                      type="button"
                      data-testid="add-page-tag-btn"
                      onClick={() => void handleAddTag()}
                      className="rounded-full bg-prism-indigo px-2 py-0.5 text-[10px] font-medium text-white"
                    >
                      Add
                    </button>
                  )}
                </div>
              </div>
            </header>

            <TipTapEditor
              pageId={activePage.id}
              contentJson={activePage.content_json}
              onChange={(contentJson, plainText) =>
                schedulePageSave(activePage.id, {
                  content_json: contentJson,
                  plain_text: plainText,
                })
              }
              onInlineAiAction={(action, text) =>
                triggerInlineAiAction(action, text, activePage.id)
              }
              inlineAiNotice={inlineAiNotice}
              onDismissNotice={dismissInlineAiNotice}
            />
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center text-center gap-3">
            <FileText size={32} strokeWidth={1.5} className="text-ink-muted" />
            <p className="text-sm font-medium text-ink">No page selected</p>
            {activeSectionId && (
              <button
                type="button"
                onClick={() =>
                  void createPage(activeSectionId, null, 'Untitled Page')
                }
                className="rounded-lg bg-prism-indigo px-3 py-1.5 text-xs font-medium text-white"
              >
                Create Page
              </button>
            )}
          </div>
        )}
      </div>

      <ExportModal />
    </div>
  );
}
