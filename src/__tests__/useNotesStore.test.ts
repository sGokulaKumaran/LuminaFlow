import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAppStore } from '../stores/useAppStore';
import { AUTOSAVE_DELAY_MS, useNotesStore } from '../stores/useNotesStore';

describe('useNotesStore', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('hydrates default notebook, section, and page on first run and supports subpage tree & cascade delete', async () => {
    await useNotesStore.getState().hydrateNotes();

    const state = useNotesStore.getState();
    expect(state.hydrated).toBe(true);
    expect(state.notebooks).toHaveLength(1);
    expect(state.activeSectionId).not.toBeNull();
    expect(state.activePageId).not.toBeNull();

    const secId = state.activeSectionId!;
    const rootPageId = state.activePageId!;

    const child = await state.createPage(secId, rootPageId, 'Child Page');
    expect(child.parent_page_id).toBe(rootPageId);
    expect(useNotesStore.getState().expandedPageIds[rootPageId]).toBe(true);

    const grandchild = await state.createPage(secId, child.id, 'Grandchild Page');
    expect(grandchild.parent_page_id).toBe(child.id);
    expect(useNotesStore.getState().pagesBySection[secId]).toHaveLength(3);

    // Cascade delete root removes root, child, and grandchild
    await useNotesStore.getState().deletePage(rootPageId);
    expect(useNotesStore.getState().pagesBySection[secId]).toHaveLength(0);
    expect(useNotesStore.getState().activePage).toBeNull();
  });

  it('debounces autosave and flushes pending edits before switching pages', async () => {
    vi.useFakeTimers();
    await useNotesStore.getState().hydrateNotes();

    const secId = useNotesStore.getState().activeSectionId!;
    const firstId = useNotesStore.getState().activePageId!;
    const secondPage = await useNotesStore.getState().createPage(secId, null, 'Second');

    await useNotesStore.getState().selectPage(firstId);
    useNotesStore.getState().schedulePageSave(firstId, {
      title: 'Updated First',
      content_json: JSON.stringify({
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Draft body' }] }],
      }),
      plain_text: 'Draft body',
    });

    expect(useNotesStore.getState().saveStatus).toBe('saving');
    expect(useNotesStore.getState().pendingSavePayload).not.toBeNull();

    // Switching pages flushes pending save immediately
    await useNotesStore.getState().selectPage(secondPage.id);
    expect(useNotesStore.getState().pendingSavePayload).toBeNull();

    await useNotesStore.getState().selectPage(firstId);
    expect(useNotesStore.getState().activePage?.title).toBe('Updated First');
    expect(useNotesStore.getState().activePage?.plain_text).toBe('Draft body');

    // Timer-driven autosave also commits
    useNotesStore.getState().schedulePageSave(firstId, {
      plain_text: 'Timer flushed text',
    });
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS + 20);
    expect(useNotesStore.getState().saveStatus).toBe('saved');
    expect(useNotesStore.getState().activePage?.plain_text).toBe('Timer flushed text');
  });

  it('normalizes tags case-insensitively, tracks page_count, and runs searchNotes', async () => {
    await useNotesStore.getState().hydrateNotes();
    const pageId = useNotesStore.getState().activePageId!;

    useNotesStore.getState().schedulePageSave(pageId, {
      title: 'Rust Architecture',
      plain_text: 'Design notes for C++ interop and SQLite FTS5',
    });
    await useNotesStore.getState().flushPendingSave();

    const tags = await useNotesStore
      .getState()
      .setPageTags(pageId, ['Rust', 'rust', 'FTS5']);
    expect(tags).toEqual(['FTS5', 'Rust']);

    const allTags = useNotesStore.getState().allTags;
    expect(allTags.find((t) => t.name === 'Rust')?.page_count).toBe(1);

    useNotesStore.getState().setSearchQuery('C++');
    await useNotesStore.getState().executeSearch();
    expect(useNotesStore.getState().searchResults).toHaveLength(1);
    expect(useNotesStore.getState().searchResults[0].page_id).toBe(pageId);

    await useNotesStore.getState().setTagFilter('Rust');
    expect(useNotesStore.getState().searchResults).toHaveLength(1);
  });

  it('handles inline AI hook gracefully with deferred_m6 status when backend router is not wired', async () => {
    await useNotesStore.getState().hydrateNotes();
    const pageId = useNotesStore.getState().activePageId!;

    const result = await useNotesStore
      .getState()
      .triggerInlineAiAction('summarize', 'Some note text', pageId);

    expect(result).toBeNull();
    expect(useAppStore.getState().aiStatus).toBe('idle');
    expect(useNotesStore.getState().inlineAiNotice?.message).toBe(
      'AI Auto-Router wires in M6',
    );
  });
});
