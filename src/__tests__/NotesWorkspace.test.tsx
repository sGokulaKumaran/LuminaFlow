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

    // Clicking between two containers does not crash the canvas
    fireEvent.click(screen.getByTestId('add-note-container-btn'));
    const containers = await screen.findAllByTestId(/^note-container-/);
    expect(containers.length).toBeGreaterThanOrEqual(1);
    fireEvent.mouseDown(containers[0]);
    expect(screen.getByTestId('freestyle-canvas')).toBeInTheDocument();
  });

  it('supports 8-direction container resizing, auto-fit double-click, and safe panel switching', async () => {
    render(<App />);
    await screen.findByTestId('freestyle-canvas');

    const container = screen.getAllByTestId(/^note-container-/)[0];
    const initialWidth = parseInt(container.style.width, 10);

    // Resize bottom-right corner (changes both width and minHeight)
    const seHandle = container.querySelector(
      '[aria-label="Resize bottom-right"]',
    ) as HTMLElement;
    expect(seHandle).not.toBeNull();
    fireEvent.mouseDown(seHandle, { clientX: 400, clientY: 200 });
    fireEvent.mouseMove(window, { clientX: 520, clientY: 340 });
    fireEvent.mouseUp(window);

    await waitFor(() => {
      expect(parseInt(container.style.width, 10)).toBe(initialWidth + 120);
      expect(parseInt(container.style.minHeight, 10)).toBeGreaterThanOrEqual(140);
    });

    // Resize bottom edge (vertical only)
    const sHandle = container.querySelector(
      '[aria-label="Resize bottom edge"]',
    ) as HTMLElement;
    expect(sHandle).not.toBeNull();
    const heightBeforeS = parseInt(container.style.minHeight, 10);
    fireEvent.mouseDown(sHandle, { clientX: 300, clientY: 340 });
    fireEvent.mouseMove(window, { clientX: 300, clientY: 400 });
    fireEvent.mouseUp(window);

    await waitFor(() => {
      expect(parseInt(container.style.minHeight, 10)).toBe(heightBeforeS + 60);
    });

    // Double-click any handle resets explicit height back to auto-fit
    fireEvent.doubleClick(sHandle);
    await waitFor(() => {
      expect(container.style.minHeight).toBe('');
    });

    // No error boundary fallback should ever appear
    expect(
      screen.queryByText('Canvas recovered from an editor state reset.'),
    ).not.toBeInTheDocument();
  });

  it('supports unified page-level Undo/Redo and non-activating Mini-Toolbar formatting controls', async () => {
    render(<App />);
    await screen.findByTestId('freestyle-canvas');

    const container = screen.getAllByTestId(/^note-container-/)[0];
    const initialWidth = parseInt(container.style.width, 10);
    const undoBtn = screen.getByTestId('canvas-undo-btn');
    const redoBtn = screen.getByTestId('canvas-redo-btn');

    // Resize container to record an undo step
    const eHandle = container.querySelector(
      '[aria-label="Resize right edge"]',
    ) as HTMLElement;
    fireEvent.mouseDown(eHandle, { clientX: 400, clientY: 200 });
    fireEvent.mouseMove(window, { clientX: 500, clientY: 200 });
    fireEvent.mouseUp(window);

    await waitFor(() => {
      expect(parseInt(container.style.width, 10)).toBe(initialWidth + 100);
      expect(undoBtn).not.toBeDisabled();
    });

    // Undo via button restores previous width and enables Redo
    fireEvent.click(undoBtn);
    await waitFor(() => {
      expect(parseInt(container.style.width, 10)).toBe(initialWidth);
      expect(redoBtn).not.toBeDisabled();
    });

    // Redo via Ctrl+Y re-applies width
    fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
    await waitFor(() => {
      expect(parseInt(container.style.width, 10)).toBe(initialWidth + 100);
    });

    // Undo via Ctrl+Z restores again
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    await waitFor(() => {
      expect(parseInt(container.style.width, 10)).toBe(initialWidth);
    });

    // Verify new OneNote Mini-Toolbar marks exist and prevent mousedown focus theft
    const toolbarBold = screen.getByTestId('toolbar-bold');
    expect(screen.getByTestId('toolbar-underline')).toBeInTheDocument();
    expect(screen.getByTestId('toolbar-strike')).toBeInTheDocument();
    expect(screen.getByTestId('toolbar-highlight')).toBeInTheDocument();

    const mousedownEvent = new MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
    });
    toolbarBold.dispatchEvent(mousedownEvent);
    expect(mousedownEvent.defaultPrevented).toBe(true);
  });

  it('supports OneNote Ink Toolbox drawing, continuous drag-erasing, Lasso Select, and Text/Highlight color palettes', async () => {
    render(<App />);
    const canvas = await screen.findByTestId('freestyle-canvas');

    // Text Color and Multi-Color Highlighter popovers open with palettes
    fireEvent.click(screen.getByTestId('toolbar-text-color'));
    expect(screen.getByTestId('toolbar-text-color-popover')).toBeInTheDocument();
    expect(screen.getByTestId('toolbar-text-color-red')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('toolbar-text-color-red'));

    fireEvent.click(screen.getByTestId('toolbar-highlight'));
    expect(screen.getByTestId('toolbar-highlight-popover')).toBeInTheDocument();
    expect(screen.getByTestId('toolbar-highlight-cyan')).toBeInTheDocument();
    expect(screen.getByTestId('toolbar-highlight-pink')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('toolbar-highlight-cyan'));

    // Select Cyan Pen preset and draw a smooth ink stroke on the overlay
    fireEvent.click(screen.getByTestId('ink-preset-pen-cyan'));
    const overlay = screen.getByTestId('canvas-ink-overlay');
    fireEvent.mouseDown(overlay, { button: 0, clientX: 60, clientY: 60 });
    fireEvent.mouseMove(canvas, { clientX: 120, clientY: 60 });
    fireEvent.mouseMove(canvas, { clientX: 180, clientY: 60 });
    fireEvent.mouseUp(canvas);

    await waitFor(() => {
      expect(screen.getAllByTestId(/^ink-stroke-/)).toHaveLength(1);
    });

    // Switch to Eraser (Stroke mode) and drag across the stroke to erase continuously
    fireEvent.click(screen.getByTestId('canvas-tool-eraser'));
    expect(screen.getByTestId('eraser-options-bar')).toBeInTheDocument();
    fireEvent.mouseDown(overlay, { button: 0, clientX: 120, clientY: 40 });
    fireEvent.mouseMove(canvas, { clientX: 120, clientY: 60 });
    fireEvent.mouseMove(canvas, { clientX: 120, clientY: 80 });
    fireEvent.mouseUp(canvas);

    await waitFor(() => {
      expect(screen.queryAllByTestId(/^ink-stroke-/)).toHaveLength(0);
    });

    // Undo restores the erased stroke
    fireEvent.click(screen.getByTestId('canvas-undo-btn'));
    await waitFor(() => {
      expect(screen.getAllByTestId(/^ink-stroke-/)).toHaveLength(1);
    });

    // Lasso Select circles the stroke and deletes it via the floating bar
    fireEvent.click(screen.getByTestId('canvas-tool-lasso'));
    fireEvent.mouseDown(overlay, { button: 0, clientX: 20, clientY: 20 });
    fireEvent.mouseMove(canvas, { clientX: 220, clientY: 20 });
    fireEvent.mouseMove(canvas, { clientX: 220, clientY: 120 });
    fireEvent.mouseMove(canvas, { clientX: 20, clientY: 120 });
    fireEvent.mouseUp(canvas);

    expect(await screen.findByTestId('lasso-action-bar')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('lasso-delete-btn'));
    await waitFor(() => {
      expect(screen.queryAllByTestId(/^ink-stroke-/)).toHaveLength(0);
    });
  });

  it('keeps page editor content strictly isolated when switching between pages', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByTestId('freestyle-canvas');
    await waitFor(() => {
      expect(useNotesStore.getState().activeSectionId).not.toBeNull();
    });

    const sectionId = useNotesStore.getState().activeSectionId!;
    const pageA = await useNotesStore
      .getState()
      .createPage(sectionId, null, 'Alpha Page');
    expect(pageA).not.toBeNull();
    useNotesStore.getState().schedulePageSave(pageA!.id, {
      content_json: JSON.stringify({
        type: 'onenote_canvas',
        containers: [
          {
            id: 'c-default',
            x: 24,
            y: 24,
            width: 560,
            content: {
              type: 'doc',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'ALPHA_UNIQUE_BODY' }],
                },
              ],
            },
          },
        ],
        shapes: [],
        strokes: [],
      }),
      plain_text: 'ALPHA_UNIQUE_BODY',
    });
    await useNotesStore.getState().flushPendingSave();

    const pageB = await useNotesStore
      .getState()
      .createPage(sectionId, null, 'Beta Page');
    expect(pageB).not.toBeNull();
    useNotesStore.getState().schedulePageSave(pageB!.id, {
      content_json: JSON.stringify({
        type: 'onenote_canvas',
        containers: [
          {
            id: 'c-default',
            x: 24,
            y: 24,
            width: 560,
            content: {
              type: 'doc',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'BETA_UNIQUE_BODY' }],
                },
              ],
            },
          },
        ],
        shapes: [],
        strokes: [],
      }),
      plain_text: 'BETA_UNIQUE_BODY',
    });
    await useNotesStore.getState().flushPendingSave();

    // Switch to Alpha Page and verify Alpha content is rendered
    await user.click(screen.getByText('Alpha Page'));
    await waitFor(() => {
      expect(screen.getByTestId('tiptap-editor')).toHaveTextContent(
        'ALPHA_UNIQUE_BODY',
      );
      expect(screen.getByTestId('tiptap-editor')).not.toHaveTextContent(
        'BETA_UNIQUE_BODY',
      );
    });

    // Switch to Beta Page and verify Beta content is rendered (never stale Alpha content)
    await user.click(screen.getByText('Beta Page'));
    await waitFor(() => {
      expect(screen.getByTestId('tiptap-editor')).toHaveTextContent(
        'BETA_UNIQUE_BODY',
      );
      expect(screen.getByTestId('tiptap-editor')).not.toHaveTextContent(
        'ALPHA_UNIQUE_BODY',
      );
    });

    // Switch back to Alpha Page again
    await user.click(screen.getByText('Alpha Page'));
    await waitFor(() => {
      expect(screen.getByTestId('tiptap-editor')).toHaveTextContent(
        'ALPHA_UNIQUE_BODY',
      );
    });
  });
});
