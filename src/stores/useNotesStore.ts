import { create } from 'zustand';
import {
  createNotebook,
  createPage,
  createSection,
  deleteNotebook,
  deletePage,
  deleteSection,
  exportNotes,
  getPage,
  listAllTags,
  listNotebooks,
  listPages,
  listSections,
  resetFallbackNotes,
  runInlineAiAction,
  searchNotes,
  setPageTags,
  updateNotebook,
  updatePage,
  updateSection,
} from '../lib/tauri';
import type {
  ExportFormat,
  ExportResultDto,
  ExportScope,
  InlineAiAction,
  InlineAiResultDto,
  NotebookDto,
  NoteSearchResultDto,
  PageDetailDto,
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
}

export interface NotesStore extends NotesStateSnapshot {
  hydrateNotes: () => Promise<void>;
  selectNotebook: (notebookId: string) => Promise<void>;
  selectSection: (sectionId: string) => Promise<void>;
  selectPage: (
    pageId: string,
    context?: { notebookId?: string; sectionId?: string },
  ) => Promise<void>;
  createNotebook: (title: string, color?: string) => Promise<NotebookDto>;
  renameNotebook: (id: string, title: string) => Promise<NotebookDto>;
  deleteNotebook: (id: string) => Promise<void>;
  createSection: (
    notebookId: string,
    title: string,
    color?: string,
  ) => Promise<SectionDto>;
  renameSection: (id: string, title: string) => Promise<SectionDto>;
  deleteSection: (id: string) => Promise<void>;
  createPage: (
    sectionId: string,
    parentPageId?: string | null,
    title?: string,
  ) => Promise<PageDetailDto>;
  deletePage: (id: string) => Promise<void>;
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
  clearError: () => void;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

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
          activeNotebookId: nb.id,
          activeSectionId: sec.id,
          activePageId: page.id,
          activePage: page,
          allTags,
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

      set((state) => ({
        notebooks,
        sectionsByNotebook: {
          ...state.sectionsByNotebook,
          [activeNotebookId]: sections,
        },
        pagesBySection: activeSectionId
          ? { ...state.pagesBySection, [activeSectionId]: pages }
          : state.pagesBySection,
        expandedPageIds: activePageId
          ? expandAncestorsForPage(activePageId, pages, state.expandedPageIds)
          : state.expandedPageIds,
        activeNotebookId,
        activeSectionId,
        activePageId,
        activePage,
        allTags,
        isLoading: false,
        hydrated: true,
      }));
    } catch (err) {
      set({ isLoading: false, error: getErrorMessage(err) });
    }
  },

  selectNotebook: async (notebookId) => {
    await get().flushPendingSave();
    set({ activeNotebookId: notebookId, error: null });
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

  selectSection: async (sectionId) => {
    await get().flushPendingSave();
    set({ activeSectionId: sectionId, error: null });
    try {
      const pages = await listPages(sectionId);
      let activePage: PageDetailDto | null = null;
      let activePageId: string | null = null;
      if (pages.length > 0) {
        activePageId = pages[0].id;
        activePage = await getPage(activePageId);
      }
      set((state) => ({
        pagesBySection: { ...state.pagesBySection, [sectionId]: pages },
        activePageId,
        activePage,
      }));
    } catch (err) {
      set({ error: getErrorMessage(err) });
    }
  },

  selectPage: async (pageId, context) => {
    if (get().activePageId === pageId && get().activePage?.id === pageId) {
      return;
    }
    await get().flushPendingSave();
    set({ error: null });
    try {
      const targetNotebookId = context?.notebookId;
      const targetSectionId = context?.sectionId;

      if (targetNotebookId && targetNotebookId !== get().activeNotebookId) {
        const sections = await listSections(targetNotebookId);
        set((state) => ({
          activeNotebookId: targetNotebookId,
          sectionsByNotebook: {
            ...state.sectionsByNotebook,
            [targetNotebookId]: sections,
          },
        }));
      }

      const detail = await getPage(pageId);
      const effectiveSectionId = targetSectionId ?? detail.section_id;

      let pages = get().pagesBySection[effectiveSectionId];
      if (!pages || effectiveSectionId !== get().activeSectionId) {
        pages = await listPages(effectiveSectionId);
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
    const allTags = await listAllTags();
    set({ allTags });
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

  deleteSection: async (id) => {
    await get().flushPendingSave();
    const activeNb = get().activeNotebookId;
    await deleteSection(id);
    if (activeNb) {
      const nextSections = (get().sectionsByNotebook[activeNb] ?? []).filter(
        (s) => s.id !== id,
      );
      const { [id]: _removedPages, ...restPages } = get().pagesBySection;
      set((state) => ({
        sectionsByNotebook: {
          ...state.sectionsByNotebook,
          [activeNb]: nextSections,
        },
        pagesBySection: restPages,
      }));
      if (get().activeSectionId === id) {
        const nextSec = nextSections[0];
        if (nextSec) {
          await get().selectSection(nextSec.id);
        } else {
          set({
            activeSectionId: null,
            activePageId: null,
            activePage: null,
          });
        }
      }
    }
    const allTags = await listAllTags();
    set({ allTags });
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

    const allTags = await listAllTags();
    set({ allTags });
    if (get().searchQuery.trim() || get().activeTagFilter) {
      await get().executeSearch();
    }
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
    useAppStore.getState().setAiStatus('thinking');
    try {
      const response = await runInlineAiAction({
        action,
        text,
        page_id: pageId,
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

  clearError: () => set({ error: null }),
}));

export function resetNotesStore(): void {
  clearSaveTimer();
  resetFallbackNotes();
  useNotesStore.setState({ ...INITIAL_NOTES_STATE });
}
