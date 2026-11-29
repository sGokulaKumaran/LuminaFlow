import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from '../App';
import { useNotesStore } from '../stores/useNotesStore';

describe('NotesWorkspace & ExportModal integration', () => {
  it('supports creating notebooks, sections, pages, subpages, collapsing tree, tagging, searching, and exporting', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByTestId('notes-workspace')).toBeInTheDocument();
    await waitFor(() => {
      expect(useNotesStore.getState().hydrated).toBe(true);
    });

    // Create a Notebook
    await user.click(screen.getByTestId('create-notebook-btn'));
    await user.type(screen.getByTestId('new-notebook-input'), 'Engineering');
    await user.click(screen.getByTestId('new-notebook-submit'));
    await waitFor(() => {
      expect(screen.getByTestId('notebooks-list')).toHaveTextContent('Engineering');
    });

    // Create a Section
    await user.click(screen.getByTestId('create-section-btn'));
    await user.type(screen.getByTestId('new-section-input'), 'Specs');
    await user.click(screen.getByTestId('new-section-submit'));
    await waitFor(() => {
      expect(screen.getByTestId('sections-list')).toHaveTextContent('Specs');
    });

    // Create a Page and a Subpage
    await user.click(screen.getByTestId('create-page-btn'));
    await waitFor(() => {
      expect(useNotesStore.getState().activePage).not.toBeNull();
    });
    const parentPageId = useNotesStore.getState().activePageId!;

    await user.clear(screen.getByTestId('page-title-input'));
    await user.type(screen.getByTestId('page-title-input'), 'Parent Spec');
    await useNotesStore.getState().flushPendingSave();

    await user.click(screen.getByTestId(`create-subpage-${parentPageId}`));
    await waitFor(() => {
      expect(screen.getByTestId('pages-tree')).toHaveTextContent('Subpage');
    });

    // Toggle collapse/expand on parent page
    const subpageId = useNotesStore.getState().activePageId!;
    expect(screen.getByTestId(`page-item-${subpageId}`)).toBeInTheDocument();
    await user.click(screen.getByTestId(`page-toggle-${parentPageId}`));
    expect(screen.queryByTestId(`page-item-${subpageId}`)).not.toBeInTheDocument();
    await user.click(screen.getByTestId(`page-toggle-${parentPageId}`));
    expect(screen.getByTestId(`page-item-${subpageId}`)).toBeInTheDocument();

    // Add and filter by Page Tag
    const tagInput = screen.getByTestId('page-tag-input');
    await user.type(tagInput, 'architecture{Enter}');
    await waitFor(() => {
      expect(screen.getByTestId('page-tag-chip-architecture')).toBeInTheDocument();
      expect(screen.getByTestId('tag-filter-architecture')).toBeInTheDocument();
    });

    // Search via FTS5 search bar
    const searchInput = screen.getByTestId('notes-search-input');
    await user.type(searchInput, 'Parent Spec');
    await waitFor(() => {
      expect(screen.getByTestId('notes-search-results')).toHaveTextContent('Parent Spec');
    });

    // Clear search to return to page tree
    await user.click(screen.getByTestId('notes-search-clear'));
    await waitFor(() => {
      expect(screen.getByTestId('pages-tree')).toBeInTheDocument();
    });

    // Open ExportModal and inspect Markdown & JSON previews
    await user.click(screen.getByTestId('open-export-modal-btn'));
    expect(await screen.findByTestId('export-modal')).toBeInTheDocument();

    await user.click(screen.getByTestId('export-scope-notebook'));
    await waitFor(() => {
      expect(screen.getByTestId('export-preview')).toHaveTextContent('# Engineering');
      expect(screen.getByTestId('export-preview')).toHaveTextContent('Parent Spec');
    });

    await user.click(screen.getByTestId('export-format-json'));
    await waitFor(() => {
      expect(screen.getByTestId('export-preview')).toHaveTextContent('"schema_version": 1');
    });

    await user.click(screen.getByTestId('export-close-btn'));
    expect(screen.queryByTestId('export-modal')).not.toBeInTheDocument();
  });

  it('preserves Ctrl+K and Ctrl+J global shortcuts when focus is inside TipTap ProseMirror', async () => {
    render(<App />);
    const editorHost = await screen.findByTestId('tiptap-editor');
    const proseMirror = editorHost.querySelector('.ProseMirror') as HTMLElement;
    expect(proseMirror).not.toBeNull();

    proseMirror.focus();

    fireEvent.keyDown(proseMirror, { key: 'k', ctrlKey: true });
    expect(await screen.findByTestId('command-palette')).toBeInTheDocument();

    fireEvent.keyDown(proseMirror, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId('command-palette')).not.toBeInTheDocument();
    });

    fireEvent.keyDown(proseMirror, { key: 'j', ctrlKey: true });
    expect(await screen.findByTestId('ai-slide-over')).toBeInTheDocument();
  });

  it('asks confirmation before deleting a page and allows restoring from Deleted Notes', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByTestId('notes-workspace')).toBeInTheDocument();
    await waitFor(() => {
      expect(useNotesStore.getState().hydrated).toBe(true);
    });

    await user.click(screen.getByTestId('create-page-btn'));
    await waitFor(() => {
      expect(useNotesStore.getState().activePage).not.toBeNull();
    });
    const pageId = useNotesStore.getState().activePageId!;
    await user.clear(screen.getByTestId('page-title-input'));
    await user.type(screen.getByTestId('page-title-input'), 'Important Notes');
    await useNotesStore.getState().flushPendingSave();

    // Click Delete -> Confirmation modal appears, Cancel keeps the page
    await user.click(screen.getByTestId(`delete-page-${pageId}`));
    expect(await screen.findByTestId('delete-confirm-modal')).toBeInTheDocument();
    await user.click(screen.getByTestId('delete-confirm-cancel'));
    expect(screen.queryByTestId('delete-confirm-modal')).not.toBeInTheDocument();
    expect(screen.getByTestId(`page-item-${pageId}`)).toBeInTheDocument();

    // Click Delete -> Confirm moves it to Deleted Notes
    await user.click(screen.getByTestId(`delete-page-${pageId}`));
    expect(await screen.findByTestId('delete-confirm-modal')).toBeInTheDocument();
    await user.click(screen.getByTestId('delete-confirm-submit'));
    await waitFor(() => {
      expect(screen.queryByTestId(`page-item-${pageId}`)).not.toBeInTheDocument();
    });

    // Open Deleted Notes modal and restore the page
    await user.click(screen.getByTestId('open-deleted-notes-btn'));
    expect(await screen.findByTestId('deleted-notes-modal')).toBeInTheDocument();
    expect(screen.getByTestId(`deleted-page-${pageId}`)).toBeInTheDocument();

    await user.click(screen.getByTestId(`restore-page-${pageId}`));
    await waitFor(() => {
      expect(screen.queryByTestId(`deleted-page-${pageId}`)).not.toBeInTheDocument();
    });
    await user.click(screen.getByTestId('deleted-notes-close-btn'));
    expect(screen.getByTestId(`page-item-${pageId}`)).toBeInTheDocument();

    // Open OneNote Keyboard Shortcuts modal
    await user.click(screen.getByTestId('open-notes-shortcuts-btn'));
    expect(await screen.findByTestId('notes-shortcuts-modal')).toBeInTheDocument();
    await user.click(screen.getByTestId('notes-shortcuts-close'));
    expect(screen.queryByTestId('notes-shortcuts-modal')).not.toBeInTheDocument();
  });

  it('does not spawn containers on right-click and prunes empty containers on left-click', async () => {
    render(<App />);
    const canvas = await screen.findByTestId('freestyle-canvas');
    const initialContainers = screen.getAllByTestId(/^note-container-/);
    expect(initialContainers).toHaveLength(1);

    // Right-click opens canvas context menu without spawning containers
    fireEvent.contextMenu(canvas, { clientX: 200, clientY: 200 });
    expect(await screen.findByTestId('canvas-context-menu')).toBeInTheDocument();
    expect(screen.getAllByTestId(/^note-container-/)).toHaveLength(1);

    // Left-click replaces empty container rather than accumulating empty boxes
    fireEvent.mouseDown(canvas, { button: 0, clientX: 250, clientY: 250 });
    await waitFor(() => {
      expect(screen.getAllByTestId(/^note-container-/)).toHaveLength(1);
    });
  });
});
