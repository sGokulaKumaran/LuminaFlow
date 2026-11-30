import { create } from 'zustand';
import {
  readCloudModelsMap,
  readSelectedAiTarget,
} from '../lib/aiManifest';
import {
  copyPageToSection,
  createNotebook,
  createPage,
  createSection,
  deleteNotebook,
  deletePage,
  deleteSection,
  emptyDeletedNotes,
  exportNotes,
  getPage,
  listAllTags,
  listDeletedNotes,
  listNotebooks,
  listPages,
  listSections,
  movePageToSection,
  permanentDeleteNotebook,
  permanentDeletePage,
  permanentDeleteSection,
  reorderNotebooks,
  reorderPages,
  reorderSections,
  resetFallbackNotes,
  restoreNotebook,
  restorePage,
  restoreSection,
  runInlineAiAction,
  searchNotes,
  setPageTags,
  updateNotebook,
  updatePage,
  updateSection,
} from '../lib/tauri';
import type {
  DeleteConfirmTarget,
  DeletedNotesDto,
  ExportFormat,
  ExportResultDto,
  ExportScope,
  InlineAiAction,
  InlineAiResultDto,
  NotebookDto,
  NoteSearchResultDto,
  PageDetailDto,
  PageOrderUpdate,
  PageSummaryDto,
  SectionDto,
  TagDto,
} from '../lib/types';
import { useAppStore } from './useAppStore';

export const AUTOSAVE_DELAY_MS = 450;

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface PendingSavePayload {
  id: string;
  title?: string;
  content_json?: string;
  plain_text?: string;
}

export interface InlineAiNotice {
  action: InlineAiAction;
  message: string;
  isError?: boolean;
}

export interface NotesStateSnapshot {
  notebooks: NotebookDto[];
  sectionsByNotebook: Record<string, SectionDto[]>;
  pagesBySection: Record<string, PageSummaryDto[]>;
  expandedNotebookIds: Record<string, boolean>;
  expandedPageIds: Record<string, boolean>;
  activeNotebookId: string | null;
  activeSectionId: string | null;
  activePageId: string | null;
  activePage: PageDetailDto | null;
  allTags: TagDto[];
  activeTagFilter: string | null;
  searchQuery: string;
  searchResults: NoteSearchResultDto[];
  isSearching: boolean;
  isLoading: boolean;
  hydrated: boolean;
  saveStatus: SaveStatus;
  error: string | null;
  inlineAiNotice: InlineAiNotice | null;
  exportModalOpen: boolean;
  lastExportResult: ExportResultDto | null;
  pendingSavePayload: PendingSavePayload | null;
  deletedNotes: DeletedNotesDto;
  deletedNotesModalOpen: boolean;
  deleteConfirmTarget: DeleteConfirmTarget | null;
  copiedPageId: string | null;
  moveOrCopyTarget: { pageId: string; title: string } | null;
}

export interface NotesStore extends NotesStateSnapshot {
  hydrateNotes: () => Promise<void>;
  toggleNotebookExpanded: (notebookId: string) => Promise<void>;
  selectNotebook: (notebookId: string) => Promise<void>;
  selectSection: (sectionId: string, notebookId?: string) => Promise<void>;
  selectPage: (
    pageId: string,
    context?: { notebookId?: string; sectionId?: string },
  ) => Promise<void>;
  createNotebook: (title: string, color?: string) => Promise<NotebookDto>;
  renameNotebook: (id: string, title: string) => Promise<NotebookDto>;
  updateNotebookColor: (id: string, color: string) => Promise<NotebookDto>;
  deleteNotebook: (id: string) => Promise<void>;
  createSection: (
    notebookId: string,
    title: string,
    color?: string,
  ) => Promise<SectionDto>;
  renameSection: (id: string, title: string) => Promise<SectionDto>;
  updateSectionColor: (id: string, color: string) => Promise<SectionDto>;
  deleteSection: (id: string) => Promise<void>;
  createPage: (
    sectionId: string,
    parentPageId?: string | null,
    title?: string,
  ) => Promise<PageDetailDto>;
  renamePage: (id: string, title: string) => Promise<void>;
  deletePage: (id: string) => Promise<void>;
  makeSubpage: (pageId: string) => Promise<void>;
  promoteSubpage: (pageId: string) => Promise<void>;
  reorderNotebooks: (orderedIds: string[]) => Promise<void>;
  reorderSections: (notebookId: string, orderedIds: string[]) => Promise<void>;
  reorderPages: (sectionId: string, updates: PageOrderUpdate[]) => Promise<void>;
  togglePageExpanded: (pageId: string) => void;
  setPageExpanded: (pageId: string, expanded: boolean) => void;
  updateActivePageTitle: (title: string) => void;
  schedulePageSave: (
    pageId: string,
    patch: Omit<PendingSavePayload, 'id'>,
  ) => void;
  flushPendingSave: () => Promise<void>;
  setPageTags: (pageId: string, tags: string[]) => Promise<string[]>;
  setTagFilter: (tag: string | null) => Promise<void>;
  setSearchQuery: (query: string) => void;
  executeSearch: (queryOverride?: string, tagOverride?: string | null) => Promise<void>;
  exportNotes: (
    scope: ExportScope,
    id: string,
    format: ExportFormat,
    destPath?: string,
  ) => Promise<ExportResultDto>;
  triggerInlineAiAction: (
    action: InlineAiAction,
    text: string,
    pageId?: string,
  ) => Promise<InlineAiResultDto | null>;
  dismissInlineAiNotice: () => void;
  openExportModal: () => Promise<void>;
  closeExportModal: () => void;
  requestDeleteConfirmation: (target: DeleteConfirmTarget) => void;
  cancelDeleteConfirmation: () => void;
  confirmDelete: () => Promise<void>;
  refreshDeletedNotes: () => Promise<void>;
  openDeletedNotesModal: () => Promise<void>;
  closeDeletedNotesModal: () => void;
  restoreDeletedItem: (kind: 'notebook' | 'section' | 'page', id: string) => Promise<void>;
  emptyDeletedNotes: () => Promise<void>;
  copyPage: (pageId: string) => void;
  pastePage: (targetSectionId?: string) => Promise<PageDetailDto | null>;
  movePage: (pageId: string, targetSectionId: string) => Promise<PageDetailDto | null>;
  openMoveOrCopyModal: (pageId: string, title: string) => Promise<void>;
  closeMoveOrCopyModal: () => void;
  openQuickNotes: () => Promise<void>;
  clearError: () => void;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let navigationSeq = 0;

function clearSaveTimer(): void {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
}

export const INITIAL_NOTES_STATE: NotesStateSnapshot = {
  notebooks: [],
  sectionsByNotebook: {},
  pagesBySection: {},
  expandedNotebookIds: {},
  expandedPageIds: {},
  activeNotebookId: null,
  activeSectionId: null,
  activePageId: null,
  activePage: null,
  allTags: [],
  activeTagFilter: null,
  searchQuery: '',
  searchResults: [],
  isSearching: false,
  isLoading: false,
  hydrated: false,
  saveStatus: 'idle',
  error: null,
  inlineAiNotice: null,
  exportModalOpen: false,
  lastExportResult: null,
  pendingSavePayload: null,
  deletedNotes: { notebooks: [], sections: [], pages: [] },
  deletedNotesModalOpen: false,
  deleteConfirmTarget: null,
  copiedPageId: null,
  moveOrCopyTarget: null,
};

function expandAncestorsForPage(
  pageId: string,
  pages: PageSummaryDto[],
  existing: Record<string, boolean>,
): Record<string, boolean> {
  const byId = new Map(pages.map((p) => [p.id, p]));
  const next = { ...existing };
  let cursor = byId.get(pageId)?.parent_page_id ?? null;
  let guard = 0;
  while (cursor && guard < 100) {
    next[cursor] = true;
    cursor = byId.get(cursor)?.parent_page_id ?? null;
    guard += 1;
  }
  return next;
}

function toSummary(detail: PageDetailDto): PageSummaryDto {
  return {
    id: detail.id,
    section_id: detail.section_id,
    parent_page_id: detail.parent_page_id,
    title: detail.title,
    sort_order: detail.sort_order,
    is_pinned: detail.is_pinned,
    tags: detail.tags,
    created_at: detail.created_at,
    updated_at: detail.updated_at,
  };
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  return String(err);
}

export const useNotesStore = create<NotesStore>((set, get) => ({
  ...INITIAL_NOTES_STATE,

  hydrateNotes: async () => {
    set({ isLoading: true, error: null });
    try {
      let notebooks = await listNotebooks();
      const allTags = await listAllTags();

      if (notebooks.length === 0) {
        const nb = await createNotebook({ title: 'Personal', color: '#4F46E5' });
        const sec = await createSection({
          notebook_id: nb.id,
          title: 'Quick Notes',
          color: '#22D3EE',
        });
        const page = await createPage({
          section_id: sec.id,
          title: 'Untitled Page',
        });
        notebooks = [nb];
        set({
          notebooks,
          sectionsByNotebook: { [nb.id]: [sec] },
          pagesBySection: { [sec.id]: [toSummary(page)] },
          expandedNotebookIds: { [nb.id]: true },
          activeNotebookId: nb.id,
          activeSectionId: sec.id,
          activePageId: page.id,
          activePage: page,
          allTags,
          deletedNotes: await listDeletedNotes(),
          isLoading: false,
          hydrated: true,
        });
        return;
      }

      const activeNotebookId = notebooks[0].id;
      const sections = await listSections(activeNotebookId);
      const activeSectionId = sections[0]?.id ?? null;
      let pages: PageSummaryDto[] = [];
      let activePage: PageDetailDto | null = null;
      let activePageId: string | null = null;

      if (activeSectionId) {
        pages = await listPages(activeSectionId);
        if (pages.length > 0) {
          activePageId = pages[0].id;
          activePage = await getPage(activePageId);
        }
      }

      const deletedNotes = await listDeletedNotes();

      set((state) => ({
        notebooks,
        sectionsByNotebook: {
          ...state.sectionsByNotebook,
          [activeNotebookId]: sections,
        },
        pagesBySection: activeSectionId
          ? { ...state.pagesBySection, [activeSectionId]: pages }
          : state.pagesBySection,
        expandedNotebookIds: {
          ...state.expandedNotebookIds,
          [activeNotebookId]: true,
        },
        expandedPageIds: activePageId
          ? expandAncestorsForPage(activePageId, pages, state.expandedPageIds)
          : state.expandedPageIds,
        activeNotebookId,
        activeSectionId,
        activePageId,
        activePage,
        allTags,
        deletedNotes,
        isLoading: false,
        hydrated: true,
      }));
    } catch (err) {
      set({ isLoading: false, error: getErrorMessage(err) });
    }
  },

  toggleNotebookExpanded: async (notebookId) => {
    const currentlyExpanded = Boolean(get().expandedNotebookIds[notebookId]);
    const nextExpanded = !currentlyExpanded;
    set((state) => ({
      expandedNotebookIds: {
        ...state.expandedNotebookIds,
        [notebookId]: nextExpanded,
      },
    }));
    if (nextExpanded && !get().sectionsByNotebook[notebookId]) {
      try {
        const sections = await listSections(notebookId);
        set((state) => ({
          sectionsByNotebook: {
            ...state.sectionsByNotebook,
            [notebookId]: sections,
          },
        }));
      } catch (err) {
        set({ error: getErrorMessage(err) });
      }
    }
  },

  selectNotebook: async (notebookId) => {
    await get().flushPendingSave();
    set((state) => ({
      activeNotebookId: notebookId,
      expandedNotebookIds: { ...state.expandedNotebookIds, [notebookId]: true },
      error: null,
    }));
    try {
      const sections = await listSections(notebookId);
      const nextSectionId = sections[0]?.id ?? null;
      let pages: PageSummaryDto[] = [];
      let activePage: PageDetailDto | null = null;
      let activePageId: string | null = null;

      if (nextSectionId) {
        pages = await listPages(nextSectionId);
        if (pages.length > 0) {
          activePageId = pages[0].id;
          activePage = await getPage(activePageId);
        }
      }

      set((state) => ({
        sectionsByNotebook: {
          ...state.sectionsByNotebook,
          [notebookId]: sections,
        },
        pagesBySection: nextSectionId
          ? { ...state.pagesBySection, [nextSectionId]: pages }
          : state.pagesBySection,
        activeSectionId: nextSectionId,
        activePageId,
        activePage,
      }));
    } catch (err) {
      set({ error: getErrorMessage(err) });
    }
  },

  selectSection: async (sectionId, notebookId) => {
    const seq = ++navigationSeq;
    await get().flushPendingSave();
    if (seq !== navigationSeq) return;
    const targetNbId = notebookId ?? get().activeNotebookId;
    set((state) => ({
      activeNotebookId: targetNbId,
      activeSectionId: sectionId,
      expandedNotebookIds: targetNbId
        ? { ...state.expandedNotebookIds, [targetNbId]: true }
        : state.expandedNotebookIds,
      error: null,
    }));
    try {
      const pages = await listPages(sectionId);
      if (seq !== navigationSeq) return;
      let activePage: PageDetailDto | null = null;
      let activePageId: string | null = null;
      if (pages.length > 0) {
        activePageId = pages[0].id;
        activePage = await getPage(activePageId);
        if (seq !== navigationSeq) return;
      }
      set((state) => ({
        pagesBySection: { ...state.pagesBySection, [sectionId]: pages },
        activePageId,
        activePage,
      }));
    } catch (err) {
      if (seq !== navigationSeq) return;
      set({ error: getErrorMessage(err) });
    }
  },

  selectPage: async (pageId, context) => {
    if (get().activePageId === pageId && get().activePage?.id === pageId) {
      return;
    }
    const seq = ++navigationSeq;
    await get().flushPendingSave();
    if (seq !== navigationSeq) return;
    set({ error: null });
    try {
      const targetNotebookId = context?.notebookId;
      const targetSectionId = context?.sectionId;

      if (targetNotebookId && targetNotebookId !== get().activeNotebookId) {
        const sections = await listSections(targetNotebookId);
        if (seq !== navigationSeq) return;
        set((state) => ({
          activeNotebookId: targetNotebookId,
          sectionsByNotebook: {
            ...state.sectionsByNotebook,
            [targetNotebookId]: sections,
          },
        }));
      }

      const detail = await getPage(pageId);
      if (seq !== navigationSeq) return;
      const effectiveSectionId = targetSectionId ?? detail.section_id;

      let pages = get().pagesBySection[effectiveSectionId];
      if (!pages || effectiveSectionId !== get().activeSectionId) {
        pages = await listPages(effectiveSectionId);
        if (seq !== navigationSeq) return;
      }

      set((state) => ({
        activeSectionId: effectiveSectionId,
        pagesBySection: {
          ...state.pagesBySection,
          [effectiveSectionId]: pages,
        },
        expandedPageIds: expandAncestorsForPage(
          detail.id,
          pages,
          state.expandedPageIds,
        ),
        activePageId: detail.id,
        activePage: detail,
        saveStatus: 'idle',
      }));
    } catch (err) {
      if (seq !== navigationSeq) return;
      set({ error: getErrorMessage(err) });
    }
  },

  createNotebook: async (title, color) => {
    await get().flushPendingSave();
    const nb = await createNotebook({ title, color });
    const sec = await createSection({
      notebook_id: nb.id,
      title: 'General',
      color: '#22D3EE',
    });
    const page = await createPage({
      section_id: sec.id,
      title: 'Untitled Page',
    });
    set((state) => ({
      notebooks: [...state.notebooks, nb],
      sectionsByNotebook: { ...state.sectionsByNotebook, [nb.id]: [sec] },
      pagesBySection: { ...state.pagesBySection, [sec.id]: [toSummary(page)] },
      expandedNotebookIds: { ...state.expandedNotebookIds, [nb.id]: true },
      activeNotebookId: nb.id,
      activeSectionId: sec.id,
      activePageId: page.id,
      activePage: page,
      error: null,
    }));
    return nb;
  },

  renameNotebook: async (id, title) => {
    const updated = await updateNotebook({ id, title });
    set((state) => ({
      notebooks: state.notebooks.map((nb) => (nb.id === id ? updated : nb)),
    }));
    return updated;
  },

  updateNotebookColor: async (id, color) => {
    const updated = await updateNotebook({ id, color });
    set((state) => ({
      notebooks: state.notebooks.map((nb) => (nb.id === id ? updated : nb)),
    }));
    return updated;
  },

  deleteNotebook: async (id) => {
    await get().flushPendingSave();
    await deleteNotebook(id);
    const remaining = get().notebooks.filter((nb) => nb.id !== id);
    const { [id]: _removed, ...restSections } = get().sectionsByNotebook;
    set({
      notebooks: remaining,
      sectionsByNotebook: restSections,
    });
    if (get().activeNotebookId === id) {
      const nextNb = remaining[0];
      if (nextNb) {
        await get().selectNotebook(nextNb.id);
      } else {
        set({
          activeNotebookId: null,
          activeSectionId: null,
          activePageId: null,
          activePage: null,
        });
      }
    }
    const [allTags, deletedNotes] = await Promise.all([
      listAllTags(),
      listDeletedNotes(),
    ]);
    set({ allTags, deletedNotes });
    if (get().searchQuery.trim() || get().activeTagFilter) {
      await get().executeSearch();
    }
  },

  createSection: async (notebookId, title, color) => {
    await get().flushPendingSave();
    const sec = await createSection({ notebook_id: notebookId, title, color });
    const page = await createPage({
      section_id: sec.id,
      title: 'Untitled Page',
    });
    set((state) => ({
      sectionsByNotebook: {
        ...state.sectionsByNotebook,
        [notebookId]: [...(state.sectionsByNotebook[notebookId] ?? []), sec],
      },
      pagesBySection: {
        ...state.pagesBySection,
        [sec.id]: [toSummary(page)],
      },
      expandedNotebookIds: { ...state.expandedNotebookIds, [notebookId]: true },
      activeNotebookId: notebookId,
      activeSectionId: sec.id,
      activePageId: page.id,
      activePage: page,
      error: null,
    }));
    return sec;
  },

  renameSection: async (id, title) => {
    const updated = await updateSection({ id, title });
    set((state) => ({
      sectionsByNotebook: {
        ...state.sectionsByNotebook,
        [updated.notebook_id]: (
          state.sectionsByNotebook[updated.notebook_id] ?? []
        ).map((s) => (s.id === id ? updated : s)),
      },
    }));
    return updated;
  },

  updateSectionColor: async (id, color) => {
    const updated = await updateSection({ id, color });
    set((state) => ({
      sectionsByNotebook: {
        ...state.sectionsByNotebook,
        [updated.notebook_id]: (
          state.sectionsByNotebook[updated.notebook_id] ?? []
        ).map((s) => (s.id === id ? updated : s)),
      },
    }));
    return updated;
  },

  deleteSection: async (id) => {
    await get().flushPendingSave();
    let ownerNbId: string | null = null;
    for (const [nbId, secs] of Object.entries(get().sectionsByNotebook)) {
      if (secs.some((s) => s.id === id)) {
        ownerNbId = nbId;
        break;
      }
    }
    await deleteSection(id);
    if (ownerNbId) {
      const nextSections = (get().sectionsByNotebook[ownerNbId] ?? []).filter(
        (s) => s.id !== id,
      );
      const { [id]: _removedPages, ...restPages } = get().pagesBySection;
      set((state) => ({
        sectionsByNotebook: {
          ...state.sectionsByNotebook,
          [ownerNbId!]: nextSections,
        },
        pagesBySection: restPages,
      }));
      if (get().activeSectionId === id) {
        const nextSec = nextSections[0];
        if (nextSec) {
          await get().selectSection(nextSec.id, ownerNbId);
        } else {
          set({
            activeSectionId: null,
            activePageId: null,
            activePage: null,
          });
        }
      }
    }
    const [allTags, deletedNotes] = await Promise.all([
      listAllTags(),
      listDeletedNotes(),
    ]);
    set({ allTags, deletedNotes });
    if (get().searchQuery.trim() || get().activeTagFilter) {
      await get().executeSearch();
    }
  },

  createPage: async (sectionId, parentPageId = null, title) => {
    await get().flushPendingSave();
    const page = await createPage({
      section_id: sectionId,
      parent_page_id: parentPageId,
      title,
    });
    const pages = await listPages(sectionId);
    set((state) => ({
      pagesBySection: { ...state.pagesBySection, [sectionId]: pages },
      expandedPageIds: parentPageId
        ? { ...state.expandedPageIds, [parentPageId]: true }
        : state.expandedPageIds,
      activeSectionId: sectionId,
      activePageId: page.id,
      activePage: page,
      saveStatus: 'idle',
      error: null,
    }));
    return page;
  },

  deletePage: async (id) => {
    const pending = get().pendingSavePayload;
    if (pending && pending.id === id) {
      clearSaveTimer();
      set({ pendingSavePayload: null });
    } else {
      await get().flushPendingSave();
    }

    const activeSectionId = get().activeSectionId;
    await deletePage(id);

    if (activeSectionId) {
      const pages = await listPages(activeSectionId);
      set((state) => ({
        pagesBySection: { ...state.pagesBySection, [activeSectionId]: pages },
      }));

      if (
        get().activePageId === id ||
        (get().activePageId && !pages.some((p) => p.id === get().activePageId))
      ) {
        const next = pages[0];
        if (next) {
          const detail = await getPage(next.id);
          set({ activePageId: detail.id, activePage: detail });
        } else {
          set({ activePageId: null, activePage: null });
        }
      }
    }

    const [allTags, deletedNotes] = await Promise.all([
      listAllTags(),
      listDeletedNotes(),
    ]);
    set({ allTags, deletedNotes });
    if (get().searchQuery.trim() || get().activeTagFilter) {
      await get().executeSearch();
    }
  },

  renamePage: async (id, title) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    const updated = await updatePage({ id, title: trimmed });
    set((state) => ({
      pagesBySection: {
        ...state.pagesBySection,
        [updated.section_id]: (
          state.pagesBySection[updated.section_id] ?? []
        ).map((p) => (p.id === id ? toSummary(updated) : p)),
      },
      activePage:
        state.activePage?.id === id ? updated : state.activePage,
    }));
  },

  makeSubpage: async (pageId) => {
    const sectionId = get().activeSectionId;
    if (!sectionId) return;
    const pages = get().pagesBySection[sectionId] ?? [];
    const target = pages.find((p) => p.id === pageId);
    if (!target) return;
    const siblings = pages.filter((p) => p.parent_page_id === target.parent_page_id);
    const idx = siblings.findIndex((p) => p.id === pageId);
    if (idx <= 0) return;
    const newParent = siblings[idx - 1];
    try {
      await updatePage({ id: pageId, parent_page_id: newParent.id });
      const refreshed = await listPages(sectionId);
      set((state) => ({
        pagesBySection: { ...state.pagesBySection, [sectionId]: refreshed },
        expandedPageIds: { ...state.expandedPageIds, [newParent.id]: true },
        activePage:
          state.activePage?.id === pageId
            ? { ...state.activePage, parent_page_id: newParent.id }
            : state.activePage,
      }));
    } catch (err) {
      set({ error: getErrorMessage(err) });
    }
  },

  promoteSubpage: async (pageId) => {
    const sectionId = get().activeSectionId;
    if (!sectionId) return;
    const pages = get().pagesBySection[sectionId] ?? [];
    const target = pages.find((p) => p.id === pageId);
    if (!target || !target.parent_page_id) return;
    const parent = pages.find((p) => p.id === target.parent_page_id);
    const nextParentId = parent?.parent_page_id ?? null;
    try {
      await updatePage({
        id: pageId,
        parent_page_id: nextParentId,
        clear_parent: nextParentId === null,
      });
      const refreshed = await listPages(sectionId);
      set((state) => ({
        pagesBySection: { ...state.pagesBySection, [sectionId]: refreshed },
        activePage:
          state.activePage?.id === pageId
            ? { ...state.activePage, parent_page_id: nextParentId }
            : state.activePage,
      }));
    } catch (err) {
      set({ error: getErrorMessage(err) });
    }
  },

  reorderNotebooks: async (orderedIds) => {
    const byId = new Map(get().notebooks.map((n) => [n.id, n]));
    const reordered = orderedIds
      .map((id, idx) => {
        const nb = byId.get(id);
        return nb ? { ...nb, sort_order: idx } : null;
      })
      .filter((n): n is NotebookDto => n !== null);
    set({ notebooks: reordered });
    await reorderNotebooks(orderedIds);
  },

  reorderSections: async (notebookId, orderedIds) => {
    const current = get().sectionsByNotebook[notebookId] ?? [];
    const byId = new Map(current.map((s) => [s.id, s]));
    const reordered = orderedIds
      .map((id, idx) => {
        const sec = byId.get(id);
        return sec ? { ...sec, sort_order: idx } : null;
      })
      .filter((s): s is SectionDto => s !== null);
    set((state) => ({
      sectionsByNotebook: {
        ...state.sectionsByNotebook,
        [notebookId]: reordered,
      },
    }));
    await reorderSections(notebookId, orderedIds);
  },

  reorderPages: async (sectionId, updates) => {
    await reorderPages(sectionId, updates);
    const refreshed = await listPages(sectionId);
    set((state) => ({
      pagesBySection: { ...state.pagesBySection, [sectionId]: refreshed },
    }));
  },

  togglePageExpanded: (pageId) =>
    set((state) => ({
      expandedPageIds: {
        ...state.expandedPageIds,
        [pageId]: !state.expandedPageIds[pageId],
      },
    })),

  setPageExpanded: (pageId, expanded) =>
    set((state) => ({
      expandedPageIds: { ...state.expandedPageIds, [pageId]: expanded },
    })),

  updateActivePageTitle: (title) => {
    const active = get().activePage;
    if (!active) return;
    get().schedulePageSave(active.id, { title });
  },

  schedulePageSave: (pageId, patch) => {
    const current = get().activePage;
    if (current && current.id === pageId) {
      const nextActive: PageDetailDto = {
        ...current,
        title: patch.title !== undefined ? patch.title : current.title,
        content_json:
          patch.content_json !== undefined
            ? patch.content_json
            : current.content_json,
        plain_text:
          patch.plain_text !== undefined ? patch.plain_text : current.plain_text,
      };
      set((state) => ({
        activePage: nextActive,
        pagesBySection:
          patch.title !== undefined
            ? {
                ...state.pagesBySection,
                [current.section_id]: (
                  state.pagesBySection[current.section_id] ?? []
                ).map((p) =>
                  p.id === pageId
                    ? { ...p, title: patch.title || 'Untitled Page' }
                    : p,
                ),
              }
            : state.pagesBySection,
      }));
    }

    const prevPending = get().pendingSavePayload;
    const merged: PendingSavePayload =
      prevPending && prevPending.id === pageId
        ? { ...prevPending, ...patch }
        : { id: pageId, ...patch };

    set({ pendingSavePayload: merged, saveStatus: 'saving' });

    clearSaveTimer();
    saveTimer = setTimeout(() => {
      void get().flushPendingSave();
    }, AUTOSAVE_DELAY_MS);
  },

  flushPendingSave: async () => {
    clearSaveTimer();
    const pending = get().pendingSavePayload;
    if (!pending) return;
    set({ pendingSavePayload: null, saveStatus: 'saving' });

    const sanitizedTitle =
      pending.title !== undefined
        ? pending.title.trim() || 'Untitled Page'
        : undefined;

    try {
      const updated = await updatePage({
        id: pending.id,
        title: sanitizedTitle,
        content_json: pending.content_json,
        plain_text: pending.plain_text,
      });

      set((state) => ({
        activePage:
          state.activePage?.id === updated.id ? updated : state.activePage,
        pagesBySection: {
          ...state.pagesBySection,
          [updated.section_id]: (
            state.pagesBySection[updated.section_id] ?? []
          ).map((p) => (p.id === updated.id ? toSummary(updated) : p)),
        },
        saveStatus: 'saved',
      }));

      if (get().searchQuery.trim() || get().activeTagFilter) {
        await get().executeSearch();
      }
    } catch (err) {
      set({ saveStatus: 'error', error: getErrorMessage(err) });
    }
  },

  setPageTags: async (pageId, tags) => {
    const saved = await setPageTags(pageId, tags);
    const allTags = await listAllTags();
    set((state) => {
      const activePage =
        state.activePage?.id === pageId
          ? { ...state.activePage, tags: saved }
          : state.activePage;
      const nextPagesBySection = { ...state.pagesBySection };
      for (const secId of Object.keys(nextPagesBySection)) {
        nextPagesBySection[secId] = nextPagesBySection[secId].map((p) =>
          p.id === pageId ? { ...p, tags: saved } : p,
        );
      }
      return {
        activePage,
        pagesBySection: nextPagesBySection,
        allTags,
      };
    });
    if (get().searchQuery.trim() || get().activeTagFilter) {
      await get().executeSearch();
    }
    return saved;
  },

  setTagFilter: async (tag) => {
    const nextTag = tag && get().activeTagFilter === tag ? null : tag;
    set({ activeTagFilter: nextTag });
    await get().executeSearch(get().searchQuery, nextTag);
  },

  setSearchQuery: (query) => set({ searchQuery: query }),

  executeSearch: async (queryOverride, tagOverride) => {
    const query = queryOverride ?? get().searchQuery;
    const tag = tagOverride !== undefined ? tagOverride : get().activeTagFilter;
    if (!query.trim() && !tag) {
      set({ searchResults: [], isSearching: false });
      return;
    }
    set({ isSearching: true });
    try {
      const results = await searchNotes({
        query,
        tag: tag ?? undefined,
        limit: 30,
      });
      set({ searchResults: results, isSearching: false });
    } catch (err) {
      set({ isSearching: false, error: getErrorMessage(err) });
    }
  },

  exportNotes: async (scope, id, format, destPath) => {
    await get().flushPendingSave();
    const res = await exportNotes({ scope, id, format, dest_path: destPath });
    set({ lastExportResult: res });
    return res;
  },

  triggerInlineAiAction: async (action, text, pageId) => {
    if (useAppStore.getState().aiStatus !== 'idle') {
      set({
        inlineAiNotice: {
          action,
          message:
            'AI is busy with another task. Wait for it to finish or stop it first.',
          isError: false,
        },
      });
      return null;
    }
    useAppStore.getState().setAiStatus('thinking');
    try {
      const { settings } = useAppStore.getState();
      const target = readSelectedAiTarget();
      const cloudModels = readCloudModelsMap();
      const modelId =
        target.modelId ||
        (target.provider === 'luminaflow'
          ? undefined
          : cloudModels[target.provider]);
      const isLocal =
        target.provider === 'luminaflow' || target.provider === 'local_custom';
      const response = await runInlineAiAction({
        action,
        text,
        page_id: pageId,
        enableLocal: true,
        enableOnlyLocal: isLocal,
        localPort: settings.llama_server_port || 11435,
        selectedProvider: target.provider,
        selectedModel: modelId,
      });
      if (response.status === 'deferred_m6') {
        set({
          inlineAiNotice: {
            action,
            message: response.message,
            isError: false,
          },
        });
        return null;
      }
      set({
        inlineAiNotice: {
          action,
          message: `Completed ${action.replace('_', ' ')}`,
          isError: false,
        },
      });
      return response.result;
    } catch (err) {
      set({
        inlineAiNotice: {
          action,
          message: getErrorMessage(err),
          isError: true,
        },
      });
      return null;
    } finally {
      useAppStore.getState().setAiStatus('idle');
    }
  },

  dismissInlineAiNotice: () => set({ inlineAiNotice: null }),

  openExportModal: async () => {
    await get().flushPendingSave();
    set({ exportModalOpen: true });
  },

  closeExportModal: () => set({ exportModalOpen: false }),

  requestDeleteConfirmation: (target) => set({ deleteConfirmTarget: target }),

  cancelDeleteConfirmation: () => set({ deleteConfirmTarget: null }),

  confirmDelete: async () => {
    const target = get().deleteConfirmTarget;
    if (!target) return;
    set({ deleteConfirmTarget: null });
    if (target.kind === 'trash') {
      await get().emptyDeletedNotes();
      return;
    }
    if (target.permanent) {
      if (target.kind === 'notebook') {
        await permanentDeleteNotebook(target.id);
      } else if (target.kind === 'section') {
        await permanentDeleteSection(target.id);
      } else {
        await permanentDeletePage(target.id);
      }
      await get().refreshDeletedNotes();
      return;
    }
    if (target.kind === 'notebook') {
      await get().deleteNotebook(target.id);
    } else if (target.kind === 'section') {
      await get().deleteSection(target.id);
    } else {
      await get().deletePage(target.id);
    }
  },

  refreshDeletedNotes: async () => {
    try {
      const deletedNotes = await listDeletedNotes();
      set({ deletedNotes });
    } catch (err) {
      set({ error: getErrorMessage(err) });
    }
  },

  openDeletedNotesModal: async () => {
    await get().refreshDeletedNotes();
    set({ deletedNotesModalOpen: true });
  },

  closeDeletedNotesModal: () => set({ deletedNotesModalOpen: false }),

  restoreDeletedItem: async (kind, id) => {
    if (kind === 'notebook') {
      await restoreNotebook(id);
    } else if (kind === 'section') {
      await restoreSection(id);
    } else {
      await restorePage(id);
    }
    const [notebooks, allTags, deletedNotes] = await Promise.all([
      listNotebooks(),
      listAllTags(),
      listDeletedNotes(),
    ]);
    const expanded = get().expandedNotebookIds;
    const nextSectionsByNb: Record<string, SectionDto[]> = {};
    for (const nb of notebooks) {
      if (expanded[nb.id] || nb.id === get().activeNotebookId) {
        nextSectionsByNb[nb.id] = await listSections(nb.id);
      }
    }
    const activeSecId = get().activeSectionId;
    const nextPagesBySec = { ...get().pagesBySection };
    if (activeSecId) {
      try {
        nextPagesBySec[activeSecId] = await listPages(activeSecId);
      } catch {
        // ignore if active section not present
      }
    }
    set({
      notebooks,
      sectionsByNotebook: nextSectionsByNb,
      pagesBySection: nextPagesBySec,
      allTags,
      deletedNotes,
    });
  },

  emptyDeletedNotes: async () => {
    await emptyDeletedNotes();
    await get().refreshDeletedNotes();
  },

  copyPage: (pageId) => set({ copiedPageId: pageId }),

  pastePage: async (targetSectionId) => {
    const sourceId = get().copiedPageId;
    const destSection = targetSectionId ?? get().activeSectionId;
    if (!sourceId || !destSection) return null;
    await get().flushPendingSave();
    const created = await copyPageToSection(sourceId, destSection);
    const pages = await listPages(destSection);
    set((state) => ({
      pagesBySection: { ...state.pagesBySection, [destSection]: pages },
      activeSectionId: destSection,
      activePageId: created.id,
      activePage: created,
    }));
    return created;
  },

  movePage: async (pageId, targetSectionId) => {
    await get().flushPendingSave();
    const sourceSectionId = get().activeSectionId;
    const moved = await movePageToSection(pageId, targetSectionId);
    const nextPagesBySection = { ...get().pagesBySection };
    if (sourceSectionId && sourceSectionId !== targetSectionId) {
      nextPagesBySection[sourceSectionId] = await listPages(sourceSectionId);
    }
    nextPagesBySection[targetSectionId] = await listPages(targetSectionId);
    set({
      pagesBySection: nextPagesBySection,
      activeSectionId: targetSectionId,
      activePageId: moved.id,
      activePage: moved,
    });
    return moved;
  },

  openMoveOrCopyModal: async (pageId, title) => {
    const notebooks = get().notebooks;
    const nextSections = { ...get().sectionsByNotebook };
    for (const nb of notebooks) {
      if (!nextSections[nb.id]) {
        nextSections[nb.id] = await listSections(nb.id);
      }
    }
    set({
      sectionsByNotebook: nextSections,
      moveOrCopyTarget: { pageId, title },
    });
  },

  closeMoveOrCopyModal: () => set({ moveOrCopyTarget: null }),

  openQuickNotes: async () => {
    const notebooks = get().notebooks;
    if (notebooks.length === 0) return;
    for (const nb of notebooks) {
      let secs = get().sectionsByNotebook[nb.id];
      if (!secs) {
        secs = await listSections(nb.id);
        set((state) => ({
          sectionsByNotebook: { ...state.sectionsByNotebook, [nb.id]: secs },
        }));
      }
      const quick = secs.find((s) => s.title.toLowerCase() === 'quick notes');
      if (quick) {
        await get().selectSection(quick.id, nb.id);
        return;
      }
    }
    const created = await get().createSection(notebooks[0].id, 'Quick Notes', '#F59E0B');
    await get().selectSection(created.id, notebooks[0].id);
  },

  clearError: () => set({ error: null }),
}));

export function resetNotesStore(): void {
  clearSaveTimer();
  resetFallbackNotes();
  useNotesStore.setState({ ...INITIAL_NOTES_STATE });
}
