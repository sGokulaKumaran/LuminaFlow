import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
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
  Hash,
  Keyboard,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Search,
  Sparkles,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import type {
  InlineAiAction,
  PageOrderUpdate,
  PageSummaryDto,
} from '../../lib/types';
import { useDismissablePopover } from '../../hooks/useDismissablePopover';
import { useAiStore } from '../../stores/useAiStore';
import { useAppStore } from '../../stores/useAppStore';
import { useNotesStore } from '../../stores/useNotesStore';
import { DeleteConfirmModal } from './DeleteConfirmModal';
import { DeletedNotesModal } from './DeletedNotesModal';
import { ExportModal } from './ExportModal';
import { FreestyleCanvas } from './FreestyleCanvas';
import { MoveOrCopyPageModal } from './MoveOrCopyPageModal';
import { NoteContextMenu, type ContextMenuState } from './NoteContextMenu';
import { NotesShortcutsModal } from './NotesShortcutsModal';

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

function countDescendants(node: PageTreeNode): number {
  return node.children.reduce(
    (sum, child) => sum + 1 + countDescendants(child),
    0,
  );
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

function formatPageTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function NotesWorkspace() {
  const notebooks = useNotesStore((s) => s.notebooks);
  const sectionsByNotebook = useNotesStore((s) => s.sectionsByNotebook);
  const pagesBySection = useNotesStore((s) => s.pagesBySection);
  const expandedNotebookIds = useNotesStore((s) => s.expandedNotebookIds);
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
  const deletedNotes = useNotesStore((s) => s.deletedNotes);

  const hydrateNotes = useNotesStore((s) => s.hydrateNotes);
  const toggleNotebookExpanded = useNotesStore(
    (s) => s.toggleNotebookExpanded,
  );
  const selectNotebook = useNotesStore((s) => s.selectNotebook);
  const selectSection = useNotesStore((s) => s.selectSection);
  const selectPage = useNotesStore((s) => s.selectPage);
  const createNotebook = useNotesStore((s) => s.createNotebook);
  const renameNotebook = useNotesStore((s) => s.renameNotebook);
  const updateNotebookColor = useNotesStore((s) => s.updateNotebookColor);
  const createSection = useNotesStore((s) => s.createSection);
  const renameSection = useNotesStore((s) => s.renameSection);
  const updateSectionColor = useNotesStore((s) => s.updateSectionColor);
  const createPage = useNotesStore((s) => s.createPage);
  const renamePage = useNotesStore((s) => s.renamePage);
  const makeSubpage = useNotesStore((s) => s.makeSubpage);
  const promoteSubpage = useNotesStore((s) => s.promoteSubpage);
  const reorderNotebooks = useNotesStore((s) => s.reorderNotebooks);
  const reorderSections = useNotesStore((s) => s.reorderSections);
  const reorderPages = useNotesStore((s) => s.reorderPages);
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
  const requestDeleteConfirmation = useNotesStore(
    (s) => s.requestDeleteConfirmation,
  );
  const openDeletedNotesModal = useNotesStore((s) => s.openDeletedNotesModal);
  const copiedPageId = useNotesStore((s) => s.copiedPageId);
  const copyPage = useNotesStore((s) => s.copyPage);
  const pastePage = useNotesStore((s) => s.pastePage);
  const openMoveOrCopyModal = useNotesStore((s) => s.openMoveOrCopyModal);
  const openQuickNotes = useNotesStore((s) => s.openQuickNotes);

  const [notebooksPaneCollapsed, setNotebooksPaneCollapsed] = useState(false);
  const [pagesPaneCollapsed, setPagesPaneCollapsed] = useState(false);
  const [notebooksWidth, setNotebooksWidth] = useState(224);
  const [pagesWidth, setPagesWidth] = useState(256);

  const [creatingNotebook, setCreatingNotebook] = useState(false);
  const [newNotebookTitle, setNewNotebookTitle] = useState('');
  const [renamingNotebookId, setRenamingNotebookId] = useState<string | null>(
    null,
  );
  const [renameNotebookTitle, setRenameNotebookTitle] = useState('');

  const [creatingSectionForNbId, setCreatingSectionForNbId] = useState<
    string | null
  >(null);
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [renamingSectionId, setRenamingSectionId] = useState<string | null>(
    null,
  );
  const [renameSectionTitle, setRenameSectionTitle] = useState('');

  const [renamingPageId, setRenamingPageId] = useState<string | null>(null);
  const [renamePageTitle, setRenamePageTitle] = useState('');
  const [isStructuring, setIsStructuring] = useState(false);
  const aiBusy = useAppStore((s) => s.aiStatus !== 'idle');
  const structureBusy = isStructuring || aiBusy;
  const [structureMenuOpen, setStructureMenuOpen] = useState(false);
  const structureMenuRef = useRef<HTMLDivElement>(null);
  useDismissablePopover(
    structureMenuOpen,
    () => setStructureMenuOpen(false),
    structureMenuRef,
  );

  const handleStructureNote = async (
    styleAction: InlineAiAction = 'structure',
  ) => {
    if (isStructuring || useAppStore.getState().aiStatus !== 'idle') return;
    setStructureMenuOpen(false);
    setIsStructuring(true);
    try {
      await useNotesStore.getState().flushPendingSave();
      const latestPage = useNotesStore.getState().activePage;
      const raw = latestPage?.plain_text.trim() ?? '';
      if (!latestPage || !raw) return;
      const res = await triggerInlineAiAction(styleAction, raw, latestPage.id);
      if (res?.text) {
        await useAiStore.getState().replaceActiveNoteWithStructured(res.text);
      }
    } finally {
      setIsStructuring(false);
    }
  };

  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [dragState, setDragState] = useState<{
    kind: 'notebook' | 'section' | 'page';
    id: string;
    notebookId?: string;
  } | null>(null);

  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!hydrated) {
      void hydrateNotes();
    }
  }, [hydrated, hydrateNotes]);

  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      const state = useNotesStore.getState();
      if (
        state.deleteConfirmTarget ||
        state.deletedNotesModalOpen ||
        state.exportModalOpen ||
        state.moveOrCopyTarget ||
        shortcutsOpen
      ) {
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      const key = (e.key ?? '').toLowerCase();

      if (
        (mod && e.shiftKey && e.altKey && key === 'n') ||
        (!mod && e.altKey && e.shiftKey && key === 'n')
      ) {
        if (state.activeSectionId && state.activePageId) {
          e.preventDefault();
          void state.createPage(state.activeSectionId, state.activePageId, 'Subpage');
        }
        return;
      }

      if (
        (mod && !e.shiftKey && !e.altKey && key === 'n') ||
        (!mod && e.altKey && !e.shiftKey && key === 'n')
      ) {
        if (state.activeSectionId) {
          e.preventDefault();
          void state.createPage(state.activeSectionId, null, 'Untitled Page');
        }
        return;
      }

      if (
        (mod && !e.shiftKey && !e.altKey && key === 't') ||
        (!mod && e.altKey && !e.shiftKey && key === 't')
      ) {
        if (state.activeNotebookId) {
          e.preventDefault();
          setNotebooksPaneCollapsed(false);
          setCreatingSectionForNbId(state.activeNotebookId);
          setNewSectionTitle('');
        }
        return;
      }

      if (mod && e.altKey && key === 'm') {
        if (state.activePage) {
          e.preventDefault();
          void state.openMoveOrCopyModal(state.activePage.id, state.activePage.title);
        }
        return;
      }

      if (mod && !e.shiftKey && !e.altKey && (key === 'c' || key === 'v')) {
        const target = e.target as HTMLElement | null;
        const tagName = target?.tagName?.toLowerCase();
        const inEditor =
          tagName === 'input' ||
          tagName === 'textarea' ||
          target?.isContentEditable ||
          Boolean(target?.closest('.ProseMirror'));
        if (!inEditor) {
          if (key === 'c' && state.activePageId) {
            e.preventDefault();
            state.copyPage(state.activePageId);
          } else if (key === 'v' && state.copiedPageId && state.activeSectionId) {
            e.preventDefault();
            void state.pastePage(state.activeSectionId);
          }
          return;
        }
      }

      if (mod && e.altKey && key === ']') {
        if (state.activePageId) {
          e.preventDefault();
          void state.makeSubpage(state.activePageId);
        }
        return;
      }

      if (mod && e.altKey && key === '[') {
        if (state.activePageId) {
          e.preventDefault();
          void state.promoteSubpage(state.activePageId);
        }
        return;
      }

      if (mod && e.shiftKey && (key === '*' || key === '8')) {
        if (state.activePageId) {
          e.preventDefault();
          state.togglePageExpanded(state.activePageId);
        }
        return;
      }

      if (mod && !e.shiftKey && !e.altKey && key === 'e') {
        e.preventDefault();
        setPagesPaneCollapsed(false);
        setTimeout(() => searchInputRef.current?.focus(), 0);
        return;
      }

      if (
        ((mod && key === 'tab') || (!mod && e.altKey && (key === ']' || key === '['))) &&
        state.activeNotebookId
      ) {
        const secs = state.sectionsByNotebook[state.activeNotebookId] ?? [];
        if (secs.length > 1 && state.activeSectionId) {
          e.preventDefault();
          const idx = secs.findIndex((s) => s.id === state.activeSectionId);
          const prev = e.shiftKey || key === '[';
          const nextIdx = prev
            ? (idx - 1 + secs.length) % secs.length
            : (idx + 1) % secs.length;
          void state.selectSection(secs[nextIdx].id, state.activeNotebookId);
        }
        return;
      }

      if (mod && (key === 'pagedown' || key === 'pageup') && state.activeSectionId) {
        const secPages = state.pagesBySection[state.activeSectionId] ?? [];
        if (secPages.length > 1 && state.activePageId) {
          e.preventDefault();
          const idx = secPages.findIndex((p) => p.id === state.activePageId);
          const nextIdx =
            key === 'pageup'
              ? (idx - 1 + secPages.length) % secPages.length
              : (idx + 1) % secPages.length;
          void state.selectPage(secPages[nextIdx].id);
        }
        return;
      }

      if (e.key === '?' && !mod) {
        const target = e.target as HTMLElement | null;
        const tagName = target?.tagName?.toLowerCase();
        if (
          tagName !== 'input' &&
          tagName !== 'textarea' &&
          !target?.isContentEditable &&
          !target?.closest('.ProseMirror')
        ) {
          e.preventDefault();
          setShortcutsOpen(true);
        }
        return;
      }

      if (e.key === 'Delete' && !mod) {
        const target = e.target as HTMLElement | null;
        const tagName = target?.tagName?.toLowerCase();
        if (
          tagName === 'input' ||
          tagName === 'textarea' ||
          target?.isContentEditable ||
          target?.closest('.ProseMirror')
        ) {
          return;
        }
        const pageRow = target?.closest('[data-testid^="page-item-"]');
        const secRow = target?.closest('[data-testid^="section-item-"]');
        const nbRow = target?.closest('[data-testid^="notebook-item-"]');
        if (pageRow) {
          const id = pageRow.getAttribute('data-testid')?.replace('page-item-', '');
          const p = (state.pagesBySection[state.activeSectionId ?? ''] ?? []).find((x) => x.id === id);
          if (p) {
            e.preventDefault();
            state.requestDeleteConfirmation({ kind: 'page', id: p.id, title: p.title || 'Untitled Page' });
          }
        } else if (secRow) {
          const id = secRow.getAttribute('data-testid')?.replace('section-item-', '');
          const s = (state.sectionsByNotebook[state.activeNotebookId ?? ''] ?? []).find((x) => x.id === id);
          if (s) {
            e.preventDefault();
            state.requestDeleteConfirmation({ kind: 'section', id: s.id, title: s.title });
          }
        } else if (nbRow) {
          const id = nbRow.getAttribute('data-testid')?.replace('notebook-item-', '');
          const n = state.notebooks.find((x) => x.id === id);
          if (n && state.notebooks.length > 1) {
            e.preventDefault();
            state.requestDeleteConfirmation({ kind: 'notebook', id: n.id, title: n.title });
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [shortcutsOpen]);

  useEffect(() => {
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
      void useNotesStore.getState().flushPendingSave();
    };
  }, []);

  const pages = activeSectionId ? pagesBySection[activeSectionId] ?? [] : [];
  const pageTree = useMemo(() => buildPageTree(pages), [pages]);
  const deletedCount =
    deletedNotes.notebooks.length +
    deletedNotes.sections.length +
    deletedNotes.pages.length;

  const startResize = (
    pane: 'notebooks' | 'pages',
    startX: number,
    initialWidth: number,
  ) => {
    const onMove = (e: MouseEvent) => {
      const delta = e.clientX - startX;
      if (pane === 'notebooks') {
        setNotebooksWidth(Math.min(360, Math.max(176, initialWidth + delta)));
      } else {
        setPagesWidth(Math.min(420, Math.max(200, initialWidth + delta)));
      }
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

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

  const handleCreateSectionSubmit = async (
    e: FormEvent,
    notebookId: string,
  ) => {
    e.preventDefault();
    const trimmed = newSectionTitle.trim();
    if (!trimmed) return;
    await createSection(notebookId, trimmed);
    setNewSectionTitle('');
    setCreatingSectionForNbId(null);
  };

  const handleRenameSectionSubmit = async (e: FormEvent, id: string) => {
    e.preventDefault();
    const trimmed = renameSectionTitle.trim();
    if (!trimmed) return;
    await renameSection(id, trimmed);
    setRenamingSectionId(null);
    setRenameSectionTitle('');
  };

  const handleRenamePageSubmit = async (e: FormEvent, id: string) => {
    e.preventDefault();
    const trimmed = renamePageTitle.trim();
    if (!trimmed) return;
    await renamePage(id, trimmed);
    setRenamingPageId(null);
    setRenamePageTitle('');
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

  const handleNotebookDrop = async (targetId: string) => {
    if (!dragState || dragState.kind !== 'notebook' || dragState.id === targetId)
      return;
    const ids = notebooks.map((n) => n.id);
    const fromIdx = ids.indexOf(dragState.id);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, dragState.id);
    setDragState(null);
    await reorderNotebooks(ids);
  };

  const handleSectionDrop = async (notebookId: string, targetId: string) => {
    if (
      !dragState ||
      dragState.kind !== 'section' ||
      dragState.notebookId !== notebookId ||
      dragState.id === targetId
    ) {
      return;
    }
    const secs = sectionsByNotebook[notebookId] ?? [];
    const ids = secs.map((s) => s.id);
    const fromIdx = ids.indexOf(dragState.id);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, dragState.id);
    setDragState(null);
    await reorderSections(notebookId, ids);
  };

  const handlePageDrop = async (
    targetPage: PageSummaryDto,
    e: DragEvent<HTMLDivElement>,
  ) => {
    e.preventDefault();
    if (
      !dragState ||
      dragState.kind !== 'page' ||
      dragState.id === targetPage.id ||
      !activeSectionId
    ) {
      return;
    }
    const dragged = pages.find((p) => p.id === dragState.id);
    if (!dragged) return;
    const targetParent = targetPage.parent_page_id;
    const siblings = pages.filter((p) => p.parent_page_id === targetParent && p.id !== dragged.id);
    const targetIdx = siblings.findIndex((p) => p.id === targetPage.id);
    const insertIdx = targetIdx === -1 ? siblings.length : targetIdx;
    siblings.splice(insertIdx, 0, dragged);
    const updates: PageOrderUpdate[] = siblings.map((p, idx) => ({
      id: p.id,
      parent_page_id: targetParent,
      sort_order: idx,
    }));
    setDragState(null);
    await reorderPages(activeSectionId, updates);
  };

  const renderPageNode = (
    node: PageTreeNode,
    depth = 0,
    siblingIndex = 0,
  ) => {
    const { page, children } = node;
    const isActive = page.id === activePageId;
    const hasChildren = children.length > 0;
    const isExpanded = Boolean(expandedPageIds[page.id]);
    const descendantCount = countDescendants(node);
    const canMakeSubpage = siblingIndex > 0 && depth < 2;
    const canPromote = Boolean(page.parent_page_id);

    if (renamingPageId === page.id) {
      return (
        <form
          key={page.id}
          onSubmit={(e) => void handleRenamePageSubmit(e, page.id)}
          style={{ paddingLeft: `${depth * 16 + 8}px` }}
          className="flex items-center gap-1 py-1 pr-1.5"
        >
          <input
            type="text"
            autoFocus
            value={renamePageTitle}
            onChange={(e) => setRenamePageTitle(e.target.value)}
            onBlur={() => setRenamingPageId(null)}
            className="min-w-0 flex-1 rounded border border-prism-cyan bg-surface px-1.5 py-0.5 text-xs text-ink focus:outline-none"
          />
          <button type="submit" className="rounded bg-prism-indigo p-0.5 text-white">
            <Check size={12} strokeWidth={1.5} />
          </button>
        </form>
      );
    }

    return (
      <div key={page.id}>
        <div
          draggable
          onDragStart={() => setDragState({ kind: 'page', id: page.id })}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => void handlePageDrop(page, e)}
          onContextMenu={(e) => {
            e.preventDefault();
            setContextMenu({
              kind: 'page',
              id: page.id,
              sectionId: page.section_id,
              title: page.title || 'Untitled Page',
              depth,
              canMakeSubpage,
              canPromote,
              x: e.clientX,
              y: e.clientY,
            });
          }}
          data-testid={`page-item-${page.id}`}
          style={{ paddingLeft: `${depth * 16 + 6}px` }}
          className={`group relative flex items-center gap-1 rounded-lg py-1.5 pr-1.5 text-xs transition-colors ${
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
                <ChevronDown size={13} strokeWidth={1.75} />
              ) : (
                <ChevronRight size={13} strokeWidth={1.75} />
              )}
            </button>
          ) : (
            <span className="w-4 shrink-0 flex items-center justify-center">
              <FileText size={11} strokeWidth={1.5} className="text-ink-muted/70" />
            </span>
          )}

          <button
            type="button"
            onClick={() => void selectPage(page.id)}
            className="min-w-0 flex-1 truncate text-left"
          >
            {page.title || 'Untitled Page'}
          </button>

          {hasChildren && !isExpanded && (
            <span className="rounded bg-surface px-1 text-[10px] text-ink-muted">
              {descendantCount}
            </span>
          )}

          {depth < 2 && (
            <button
              type="button"
              title="Add Subpage"
              data-testid={`create-subpage-${page.id}`}
              onClick={(e) => {
                e.stopPropagation();
                void createPage(page.section_id, page.id, 'Subpage');
              }}
              className="opacity-0 group-hover:opacity-100 rounded p-0.5 text-ink-muted hover:bg-surface hover:text-prism-cyan"
            >
              <Plus size={12} strokeWidth={1.5} />
            </button>
          )}
          <button
            type="button"
            title="Page Options"
            onClick={(e) => {
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              setContextMenu({
                kind: 'page',
                id: page.id,
                sectionId: page.section_id,
                title: page.title || 'Untitled Page',
                depth,
                canMakeSubpage,
                canPromote,
                x: rect.right,
                y: rect.bottom,
              });
            }}
            className="opacity-0 group-hover:opacity-100 rounded p-0.5 text-ink-muted hover:bg-surface hover:text-ink"
          >
            <MoreHorizontal size={12} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            title="Delete Page"
            data-testid={`delete-page-${page.id}`}
            onClick={(e) => {
              e.stopPropagation();
              requestDeleteConfirmation({
                kind: 'page',
                id: page.id,
                title: page.title || 'Untitled Page',
                childSummary:
                  descendantCount > 0
                    ? `${descendantCount} subpage${descendantCount === 1 ? '' : 's'}`
                    : undefined,
              });
            }}
            className="opacity-0 group-hover:opacity-100 rounded p-0.5 text-ink-muted hover:bg-surface hover:text-rose-400"
          >
            <Trash2 size={12} strokeWidth={1.5} />
          </button>
        </div>

        {hasChildren && isExpanded && (
          <div className="mt-0.5 space-y-0.5">
            {children.map((child, idx) => renderPageNode(child, depth + 1, idx))}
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
      {/* Pane 1: OneNote-Style Notebooks & Nested Sections Tree */}
      {!notebooksPaneCollapsed && (
        <>
          <aside
            style={{ width: `${notebooksWidth}px` }}
            className="flex shrink-0 flex-col min-h-0 bg-surface"
          >
            <div className="flex items-center justify-between px-3 py-2.5 border-b border-subtle">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Notebooks
              </span>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  title="New Notebook"
                  data-testid="create-notebook-btn"
                  onClick={() => setCreatingNotebook((prev) => !prev)}
                  className="rounded-md p-1 text-ink-secondary hover:bg-elevated hover:text-ink"
                >
                  <Plus size={14} strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  title="Collapse Notebooks Pane"
                  onClick={() => setNotebooksPaneCollapsed(true)}
                  className="rounded-md p-1 text-ink-muted hover:bg-elevated hover:text-ink"
                >
                  <PanelLeftClose size={14} strokeWidth={1.5} />
                </button>
              </div>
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
                const isNbActive = nb.id === activeNotebookId;
                const isNbExpanded = Boolean(expandedNotebookIds[nb.id]);
                const nbSections = sectionsByNotebook[nb.id] ?? [];

                return (
                  <div key={nb.id} className="space-y-0.5">
                    {renamingNotebookId === nb.id ? (
                      <form
                        onSubmit={(e) =>
                          void handleRenameNotebookSubmit(e, nb.id)
                        }
                        className="flex items-center gap-1 px-1 py-0.5"
                      >
                        <input
                          type="text"
                          autoFocus
                          value={renameNotebookTitle}
                          onChange={(e) =>
                            setRenameNotebookTitle(e.target.value)
                          }
                          className="min-w-0 flex-1 rounded border border-prism-cyan bg-canvas px-1.5 py-0.5 text-xs text-ink focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="rounded bg-prism-indigo p-0.5 text-white"
                        >
                          <Check size={12} strokeWidth={1.5} />
                        </button>
                      </form>
                    ) : (
                      <div
                        draggable
                        onDragStart={() =>
                          setDragState({ kind: 'notebook', id: nb.id })
                        }
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => void handleNotebookDrop(nb.id)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setContextMenu({
                            kind: 'notebook',
                            id: nb.id,
                            title: nb.title,
                            color: nb.color,
                            x: e.clientX,
                            y: e.clientY,
                          });
                        }}
                        data-testid={`notebook-item-${nb.id}`}
                        className={`group flex items-center gap-1.5 rounded-lg px-1.5 py-1.5 text-xs transition-colors ${
                          isNbActive
                            ? 'bg-elevated text-ink font-semibold'
                            : 'text-ink-secondary hover:bg-elevated/60 hover:text-ink'
                        }`}
                      >
                        <button
                          type="button"
                          aria-label={
                            isNbExpanded
                              ? `Collapse ${nb.title}`
                              : `Expand ${nb.title}`
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            void toggleNotebookExpanded(nb.id);
                          }}
                          className="flex h-4 w-4 shrink-0 items-center justify-center rounded text-ink-muted hover:text-ink"
                        >
                          {isNbExpanded ? (
                            <ChevronDown size={13} strokeWidth={1.75} />
                          ) : (
                            <ChevronRight size={13} strokeWidth={1.75} />
                          )}
                        </button>

                        <Book
                          size={14}
                          strokeWidth={1.75}
                          style={{ color: nb.color }}
                          className="shrink-0"
                        />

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
                            onClick={() =>
                              requestDeleteConfirmation({
                                kind: 'notebook',
                                id: nb.id,
                                title: nb.title,
                                childSummary:
                                  nbSections.length > 0
                                    ? `${nbSections.length} section${nbSections.length === 1 ? '' : 's'} and all pages inside`
                                    : undefined,
                              })
                            }
                            className="opacity-0 group-hover:opacity-100 rounded p-0.5 text-ink-muted hover:text-rose-400"
                          >
                            <Trash2 size={11} strokeWidth={1.5} />
                          </button>
                        )}
                      </div>
                    )}

                    {/* Nested Sections inside Expanded Notebook */}
                    {isNbExpanded && (
                      <div
                        data-testid={
                          isNbActive
                            ? 'sections-list'
                            : `sections-list-${nb.id}`
                        }
                        className="ml-4 pl-2 border-l border-subtle space-y-0.5 py-0.5"
                      >
                        {nbSections.map((sec) => {
                          const isSecActive = sec.id === activeSectionId;
                          if (renamingSectionId === sec.id) {
                            return (
                              <form
                                key={sec.id}
                                onSubmit={(e) =>
                                  void handleRenameSectionSubmit(e, sec.id)
                                }
                                className="flex items-center gap-1 px-1 py-0.5"
                              >
                                <input
                                  type="text"
                                  autoFocus
                                  value={renameSectionTitle}
                                  onChange={(e) =>
                                    setRenameSectionTitle(e.target.value)
                                  }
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
                              key={sec.id}
                              draggable
                              onDragStart={() =>
                                setDragState({
                                  kind: 'section',
                                  id: sec.id,
                                  notebookId: nb.id,
                                })
                              }
                              onDragOver={(e) => e.preventDefault()}
                              onDrop={() => void handleSectionDrop(nb.id, sec.id)}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                setContextMenu({
                                  kind: 'section',
                                  id: sec.id,
                                  notebookId: nb.id,
                                  title: sec.title,
                                  color: sec.color,
                                  x: e.clientX,
                                  y: e.clientY,
                                });
                              }}
                              data-testid={`section-item-${sec.id}`}
                              className={`group flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors ${
                                isSecActive
                                  ? 'bg-elevated text-ink font-medium border border-strong'
                                  : 'text-ink-secondary hover:bg-elevated/60 hover:text-ink border border-transparent'
                              }`}
                            >
                              <span
                                className="h-3.5 w-1 shrink-0 rounded-full"
                                style={{ backgroundColor: sec.color }}
                              />
                              <button
                                type="button"
                                onClick={() => void selectSection(sec.id, nb.id)}
                                className="min-w-0 flex-1 truncate text-left"
                              >
                                {sec.title}
                              </button>
                              {nbSections.length > 1 && (
                                <button
                                  type="button"
                                  title="Delete Section"
                                  data-testid={`delete-section-${sec.id}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const secPages =
                                      pagesBySection[sec.id]?.length ?? 0;
                                    requestDeleteConfirmation({
                                      kind: 'section',
                                      id: sec.id,
                                      title: sec.title,
                                      childSummary:
                                        secPages > 0
                                          ? `${secPages} page${secPages === 1 ? '' : 's'} inside`
                                          : 'all pages inside',
                                    });
                                  }}
                                  className="opacity-0 group-hover:opacity-100 text-ink-muted hover:text-rose-400"
                                >
                                  <Trash2 size={11} strokeWidth={1.5} />
                                </button>
                              )}
                            </div>
                          );
                        })}

                        {creatingSectionForNbId === nb.id ? (
                          <form
                            onSubmit={(e) =>
                              void handleCreateSectionSubmit(e, nb.id)
                            }
                            className="flex items-center gap-1 pt-1"
                          >
                            <input
                              type="text"
                              autoFocus
                              data-testid="new-section-input"
                              value={newSectionTitle}
                              onChange={(e) =>
                                setNewSectionTitle(e.target.value)
                              }
                              placeholder="Section name..."
                              className="min-w-0 flex-1 rounded-md border border-strong bg-canvas px-2 py-1 text-xs text-ink placeholder:text-ink-muted focus:border-prism-cyan focus:outline-none"
                            />
                            <button
                              type="submit"
                              data-testid="new-section-submit"
                              className="rounded-md bg-prism-indigo p-1 text-white"
                            >
                              <Check size={12} strokeWidth={1.5} />
                            </button>
                          </form>
                        ) : (
                          <button
                            type="button"
                            data-testid={
                              isNbActive
                                ? 'create-section-btn'
                                : `create-section-btn-${nb.id}`
                            }
                            onClick={() => {
                              setCreatingSectionForNbId(nb.id);
                              setNewSectionTitle('');
                            }}
                            className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] text-ink-muted hover:bg-elevated/60 hover:text-ink"
                          >
                            <Plus size={12} strokeWidth={1.5} />
                            <span>New Section</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Quick Notes, Deleted Notes & Tags Footer */}
            <div className="border-t border-subtle p-2.5 space-y-2">
              <button
                type="button"
                data-testid="open-quick-notes-btn"
                onClick={() => void openQuickNotes()}
                className="flex w-full items-center gap-1.5 rounded-lg border border-subtle bg-canvas px-2.5 py-1.5 text-xs text-ink-secondary hover:border-amber-400/50 hover:text-ink transition-colors"
              >
                <StickyNote size={13} strokeWidth={1.5} className="text-amber-400" />
                <span>Quick Notes</span>
              </button>
              <button
                type="button"
                data-testid="open-deleted-notes-btn"
                onClick={() => void openDeletedNotesModal()}
                className="flex w-full items-center justify-between rounded-lg border border-subtle bg-canvas px-2.5 py-1.5 text-xs text-ink-secondary hover:border-strong hover:text-ink transition-colors"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Trash2 size={13} strokeWidth={1.5} />
                  <span>Deleted Notes</span>
                </span>
                {deletedCount > 0 && (
                  <span
                    data-testid="deleted-notes-count"
                    className="rounded-full bg-elevated px-1.5 py-0.5 text-[10px] font-medium text-ink"
                  >
                    {deletedCount}
                  </span>
                )}
              </button>

              <div>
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
                  className="flex flex-wrap gap-1 max-h-24 overflow-y-auto"
                >
                  {allTags.length === 0 ? (
                    <span className="text-[11px] text-ink-muted">
                      No tags yet
                    </span>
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
            </div>
          </aside>
          <div
            role="separator"
            aria-orientation="vertical"
            onMouseDown={(e) =>
              startResize('notebooks', e.clientX, notebooksWidth)
            }
            className="w-1 shrink-0 cursor-col-resize border-r border-subtle bg-transparent hover:bg-prism-cyan/40 transition-colors"
          />
        </>
      )}

      {/* Pane 2: OneNote-Style Pages & Subpages Panel */}
      {!pagesPaneCollapsed && (
        <>
          <aside
            style={{ width: `${pagesWidth}px` }}
            className="flex shrink-0 flex-col min-h-0 bg-canvas"
          >
            {/* FTS5 Search Bar */}
            <div className="border-b border-subtle p-2.5 space-y-2">
              <div className="relative flex items-center">
                <Search
                  size={14}
                  strokeWidth={1.5}
                  className="pointer-events-none absolute left-2.5 text-ink-muted"
                />
                <input
                  ref={searchInputRef}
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

              {!showingSearchResults && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    title="Add Page"
                    data-testid="create-page-btn"
                    disabled={!activeSectionId}
                    onClick={() =>
                      activeSectionId &&
                      void createPage(activeSectionId, null, 'Untitled Page')
                    }
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-strong bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:border-prism-cyan disabled:opacity-40 transition-colors"
                  >
                    <FilePlus size={13} strokeWidth={1.5} />
                    <span>Add Page</span>
                  </button>
                  <button
                    type="button"
                    title="Collapse Pages Pane"
                    onClick={() => setPagesPaneCollapsed(true)}
                    className="rounded-lg border border-subtle bg-surface p-1.5 text-ink-muted hover:text-ink"
                  >
                    <PanelLeftClose size={13} strokeWidth={1.5} />
                  </button>
                </div>
              )}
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
              <div
                data-testid="pages-tree"
                className="flex-1 min-h-0 overflow-y-auto p-2 space-y-0.5"
              >
                {pageTree.length === 0 ? (
                  <div className="px-2 py-4 text-center text-xs text-ink-muted">
                    No pages in this section
                  </div>
                ) : (
                  pageTree.map((node, idx) => renderPageNode(node, 0, idx))
                )}
              </div>
            )}
          </aside>
          <div
            role="separator"
            aria-orientation="vertical"
            onMouseDown={(e) => startResize('pages', e.clientX, pagesWidth)}
            className="w-1 shrink-0 cursor-col-resize border-r border-subtle bg-transparent hover:bg-prism-cyan/40 transition-colors"
          />
        </>
      )}

      {/* Pane 3: Active Page Header & TipTap Editor */}
      <div className="flex min-w-0 flex-1 flex-col min-h-0 bg-canvas p-5">
        {(notebooksPaneCollapsed || pagesPaneCollapsed) && (
          <div className="mb-2 flex items-center gap-2">
            {notebooksPaneCollapsed && (
              <button
                type="button"
                onClick={() => setNotebooksPaneCollapsed(false)}
                className="inline-flex items-center gap-1 rounded-lg border border-subtle bg-surface px-2 py-1 text-[11px] text-ink-secondary hover:text-ink"
              >
                <PanelLeftOpen size={12} strokeWidth={1.5} />
                <span>Notebooks</span>
              </button>
            )}
            {pagesPaneCollapsed && (
              <button
                type="button"
                onClick={() => setPagesPaneCollapsed(false)}
                className="inline-flex items-center gap-1 rounded-lg border border-subtle bg-surface px-2 py-1 text-[11px] text-ink-secondary hover:text-ink"
              >
                <PanelLeftOpen size={12} strokeWidth={1.5} />
                <span>Pages</span>
              </button>
            )}
          </div>
        )}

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
                    data-testid="toggle-full-page-btn"
                    title={
                      notebooksPaneCollapsed && pagesPaneCollapsed
                        ? 'Exit Full Page View'
                        : 'Full Page View'
                    }
                    onClick={() => {
                      const isFull = notebooksPaneCollapsed && pagesPaneCollapsed;
                      setNotebooksPaneCollapsed(!isFull);
                      setPagesPaneCollapsed(!isFull);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-subtle bg-surface px-2 py-1 text-xs text-ink-secondary hover:border-prism-cyan hover:text-ink transition-colors"
                  >
                    {notebooksPaneCollapsed && pagesPaneCollapsed ? (
                      <Minimize2 size={13} strokeWidth={1.5} />
                    ) : (
                      <Maximize2 size={13} strokeWidth={1.5} />
                    )}
                  </button>
                  <button
                    type="button"
                    data-testid="open-notes-shortcuts-btn"
                    title="Keyboard Shortcuts"
                    onClick={() => setShortcutsOpen(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-subtle bg-surface px-2 py-1 text-xs text-ink-secondary hover:border-prism-cyan hover:text-ink transition-colors"
                  >
                    <Keyboard size={13} strokeWidth={1.5} />
                  </button>
                  <div ref={structureMenuRef} className="relative inline-flex items-center">
                    <button
                      type="button"
                      data-testid="structure-note-btn"
                      disabled={structureBusy}
                      title={
                        aiBusy && !isStructuring
                          ? 'AI is busy with another task — wait or stop it first'
                          : 'Structure messy note in-place with active AI model (Ctrl+Z to undo)'
                      }
                      onClick={() => void handleStructureNote('structure')}
                      className="inline-flex items-center gap-1.5 rounded-l-lg border border-prism-cyan/40 bg-prism-indigo/15 px-2.5 py-1 text-xs font-medium text-ink hover:border-prism-cyan disabled:opacity-60 transition-colors"
                    >
                      <Sparkles
                        size={13}
                        strokeWidth={1.5}
                        className={`text-prism-cyan ${structureBusy ? 'animate-spin' : ''}`}
                      />
                      <span>
                        {isStructuring
                          ? 'Structuring...'
                          : aiBusy
                            ? 'AI Busy...'
                            : 'Structure Note'}
                      </span>
                    </button>
                    <button
                      type="button"
                      data-testid="structure-note-menu-btn"
                      disabled={structureBusy}
                      title={
                        aiBusy && !isStructuring
                          ? 'AI is busy with another task — wait or stop it first'
                          : 'Choose structuring style'
                      }
                      onClick={() => setStructureMenuOpen((v) => !v)}
                      className="inline-flex items-center rounded-r-lg border border-l-0 border-prism-cyan/40 bg-prism-indigo/15 px-1.5 py-1 text-ink-secondary hover:border-prism-cyan hover:text-ink disabled:opacity-60 transition-colors"
                    >
                      <ChevronDown size={13} />
                    </button>
                    {structureMenuOpen && (
                      <div
                        data-testid="structure-note-menu"
                        className="absolute right-0 top-full z-40 mt-1 w-44 rounded-xl border border-strong bg-surface p-1 shadow-2xl text-xs"
                      >
                        {(
                          [
                            { id: 'structure', label: 'Clean Outline' },
                            { id: 'structure_meeting', label: 'Meeting Notes' },
                            { id: 'structure_study', label: 'Study Notes' },
                            {
                              id: 'structure_checklist',
                              label: 'Action Checklist',
                            },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => void handleStructureNote(opt.id)}
                            className="flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-ink hover:bg-elevated hover:text-prism-cyan"
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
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

              <div className="text-[11px] text-ink-muted">
                {formatPageTimestamp(activePage.updated_at || activePage.created_at)}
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
                    <Hash
                      size={10}
                      strokeWidth={1.5}
                      className="text-prism-cyan"
                    />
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

            <FreestyleCanvas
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
      <DeleteConfirmModal />
      <DeletedNotesModal />
      <MoveOrCopyPageModal />
      <NotesShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
      <NoteContextMenu
        menu={contextMenu}
        onClose={() => setContextMenu(null)}
        onRename={() => {
          if (!contextMenu) return;
          if (contextMenu.kind === 'notebook') {
            setRenamingNotebookId(contextMenu.id);
            setRenameNotebookTitle(contextMenu.title);
          } else if (contextMenu.kind === 'section') {
            setRenamingSectionId(contextMenu.id);
            setRenameSectionTitle(contextMenu.title);
          } else {
            setRenamingPageId(contextMenu.id);
            setRenamePageTitle(contextMenu.title);
          }
        }}
        onColorChange={(color) => {
          if (!contextMenu) return;
          if (contextMenu.kind === 'notebook') {
            void updateNotebookColor(contextMenu.id, color);
          } else if (contextMenu.kind === 'section') {
            void updateSectionColor(contextMenu.id, color);
          }
        }}
        onNewSection={() => {
          if (contextMenu?.kind === 'notebook') {
            setCreatingSectionForNbId(contextMenu.id);
            setNewSectionTitle('');
          }
        }}
        onNewPage={() => {
          if (contextMenu?.kind === 'section') {
            void createPage(contextMenu.id, null, 'Untitled Page');
          }
        }}
        onAddSubpage={() => {
          if (contextMenu?.kind === 'page') {
            void createPage(contextMenu.sectionId, contextMenu.id, 'Subpage');
          }
        }}
        onMakeSubpage={() => {
          if (contextMenu?.kind === 'page') {
            void makeSubpage(contextMenu.id);
          }
        }}
        onPromoteSubpage={() => {
          if (contextMenu?.kind === 'page') {
            void promoteSubpage(contextMenu.id);
          }
        }}
        onCopyPage={() => {
          if (contextMenu?.kind === 'page') {
            copyPage(contextMenu.id);
          }
        }}
        onCopyLinkToPage={() => {
          if (contextMenu?.kind === 'page') {
            void navigator.clipboard?.writeText(
              `[[${contextMenu.title}]] (luminaflow://page/${contextMenu.id})`,
            );
          }
        }}
        onPastePage={() => {
          if (contextMenu?.kind === 'section') {
            void pastePage(contextMenu.id);
          }
        }}
        canPastePage={Boolean(copiedPageId)}
        onMoveOrCopyPage={() => {
          if (contextMenu?.kind === 'page') {
            void openMoveOrCopyModal(contextMenu.id, contextMenu.title);
          }
        }}
        onDelete={() => {
          if (!contextMenu) return;
          requestDeleteConfirmation({
            kind: contextMenu.kind,
            id: contextMenu.id,
            title: contextMenu.title,
          });
        }}
      />
    </div>
  );
}
