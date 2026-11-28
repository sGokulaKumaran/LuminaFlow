import { expect, test } from '../harness/fixtures.ts';

function uniqueId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

interface NotebookDto {
  id: string;
  title: string;
}

interface SectionDto {
  id: string;
  notebook_id: string;
  title: string;
}

interface PageSummaryDto {
  id: string;
  section_id: string;
  parent_page_id: string | null;
  title: string;
  tags: string[];
}

interface PageDetailDto extends PageSummaryDto {
  content_json: string;
  plain_text: string;
}

interface ExportResultDto {
  content: string;
  saved_path: string | null;
}

test.describe('Tier 1 — R2 OneNote Hierarchy, FTS5 Search, Tags, TipTap & Export (F05–F08)', () => {
  // --------------------------------------------------------------------------
  // F05 — OneNote Hierarchy CRUD (5 tests)
  // --------------------------------------------------------------------------

  test('[T1-F05-01] Create and rename a Notebook in sidebar and persist via list_notebooks', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('nb');
    const initialTitle = `NB-${uid}`;
    const renamedTitle = `NB-Renamed-${uid}`;
    let createdId: string | null = null;

    try {
      await page.getByTestId('create-notebook-btn').click();
      await page.getByTestId('new-notebook-input').fill(initialTitle);
      await page.getByTestId('new-notebook-submit').click();

      await expect(page.getByTestId('notebooks-list')).toContainText(initialTitle);
      const all = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
      const created = all.find((n) => n.title === initialTitle);
      expect(created).toBeDefined();
      createdId = created!.id;

      const nbRow = page.getByTestId(`notebook-item-${createdId}`);
      await nbRow.hover();
      await page.getByTestId(`rename-notebook-${createdId}`).click();

      const renameInput = page.getByTestId('notebooks-list').locator('input[type="text"]');
      await expect(renameInput).toBeVisible();
      await renameInput.fill(renamedTitle);
      await renameInput.press('Enter');

      await expect(page.getByTestId('notebooks-list')).toContainText(renamedTitle);
      const updated = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
      expect(updated.some((n) => n.id === createdId && n.title === renamedTitle)).toBe(true);
    } finally {
      if (createdId) {
        await ipcBridge.invoke('delete_notebook', { id: createdId }).catch(() => {});
      }
    }
  });

  test('[T1-F05-02] Create multiple Sections inside a Notebook and switch between them', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('sec');
    const nbTitle = `SecHost-${uid}`;
    const secATitle = `Alpha-${uid}`;
    const secBTitle = `Beta-${uid}`;
    let nbId: string | null = null;

    try {
      await page.getByTestId('create-notebook-btn').click();
      await page.getByTestId('new-notebook-input').fill(nbTitle);
      await page.getByTestId('new-notebook-submit').click();
      await expect(page.getByTestId('notebooks-list')).toContainText(nbTitle);

      const nbs = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
      nbId = nbs.find((n) => n.title === nbTitle)!.id;

      await page.getByTestId('create-section-btn').click();
      await page.getByTestId('new-section-input').fill(secATitle);
      await page.getByTestId('new-section-submit').click();
      await expect(page.getByTestId('sections-list')).toContainText(secATitle);

      await page.getByTestId('create-section-btn').click();
      await page.getByTestId('new-section-input').fill(secBTitle);
      await page.getByTestId('new-section-submit').click();
      await expect(page.getByTestId('sections-list')).toContainText(secBTitle);

      const sections = await ipcBridge.invoke<SectionDto[]>('list_sections', {
        notebook_id: nbId,
      });
      const secA = sections.find((s) => s.title === secATitle)!;
      const secB = sections.find((s) => s.title === secBTitle)!;
      expect(secA).toBeDefined();
      expect(secB).toBeDefined();

      // Edit active page title in Section B, then switch to Section A and back
      await page.getByTestId('page-title-input').fill(`PageInBeta-${uid}`);
      await expect(page.getByTestId('page-save-status')).toHaveText('Saved');

      await page.getByTestId(`section-item-${secA.id}`).locator('button').first().click();
      await expect(page.getByTestId('page-title-input')).toHaveValue('Untitled Page');

      await page.getByTestId(`section-item-${secB.id}`).locator('button').first().click();
      await expect(page.getByTestId('page-title-input')).toHaveValue(`PageInBeta-${uid}`);
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T1-F05-03] Create, edit title with autosave Saved confirmation, and delete a Page', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('pg');
    const nbTitle = `PageHost-${uid}`;
    const pageTitle = `Page-${uid}`;
    let nbId: string | null = null;

    try {
      await page.getByTestId('create-notebook-btn').click();
      await page.getByTestId('new-notebook-input').fill(nbTitle);
      await page.getByTestId('new-notebook-submit').click();
      await expect(page.getByTestId('notebooks-list')).toContainText(nbTitle);

      const nbs = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
      nbId = nbs.find((n) => n.title === nbTitle)!.id;

      await page.getByTestId('create-page-btn').click();
      await page.getByTestId('page-title-input').fill(pageTitle);
      await expect(page.getByTestId('page-save-status')).toHaveText('Saved');
      await expect(page.getByTestId('pages-tree')).toContainText(pageTitle);

      const sections = await ipcBridge.invoke<SectionDto[]>('list_sections', {
        notebook_id: nbId,
      });
      const pages = await ipcBridge.invoke<PageSummaryDto[]>('list_pages', {
        section_id: sections[0].id,
      });
      const createdPage = pages.find((p) => p.title === pageTitle)!;
      expect(createdPage).toBeDefined();

      await page.getByTestId(`delete-page-${createdPage.id}`).click();
      await expect(page.getByTestId(`page-item-${createdPage.id}`)).toHaveCount(0);
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T1-F05-04] Create nested Subpages and collapse/expand the subpage tree', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('sub');
    const nbTitle = `SubHost-${uid}`;
    let nbId: string | null = null;

    try {
      await page.getByTestId('create-notebook-btn').click();
      await page.getByTestId('new-notebook-input').fill(nbTitle);
      await page.getByTestId('new-notebook-submit').click();
      await expect(page.getByTestId('notebooks-list')).toContainText(nbTitle);

      const nbs = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
      nbId = nbs.find((n) => n.title === nbTitle)!.id;
      const sections = await ipcBridge.invoke<SectionDto[]>('list_sections', {
        notebook_id: nbId,
      });
      const pagesBefore = await ipcBridge.invoke<PageSummaryDto[]>('list_pages', {
        section_id: sections[0].id,
      });
      const parentId = pagesBefore[0].id;

      await page.getByTestId(`create-subpage-${parentId}`).click();
      await expect
        .poll(async () => {
          const list = await ipcBridge.invoke<PageSummaryDto[]>('list_pages', {
            section_id: sections[0].id,
          });
          return list.filter((p) => p.parent_page_id === parentId).length;
        })
        .toBe(1);

      const pagesAfter = await ipcBridge.invoke<PageSummaryDto[]>('list_pages', {
        section_id: sections[0].id,
      });
      const child = pagesAfter.find((p) => p.parent_page_id === parentId)!;
      await expect(page.getByTestId(`page-item-${child.id}`)).toBeVisible();

      // Collapse parent
      await page.getByTestId(`page-toggle-${parentId}`).click();
      await expect(page.getByTestId(`page-item-${child.id}`)).toHaveCount(0);

      // Expand parent
      await page.getByTestId(`page-toggle-${parentId}`).click();
      await expect(page.getByTestId(`page-item-${child.id}`)).toBeVisible();
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T1-F05-05] Delete Section and Delete Notebook remove items cleanly when multiple exist', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('del');
    const nb2Title = `DeleteNB-${uid}`;
    const sec2Title = `DeleteSec-${uid}`;
    let nb2Id: string | null = null;

    try {
      await page.getByTestId('create-notebook-btn').click();
      await page.getByTestId('new-notebook-input').fill(nb2Title);
      await page.getByTestId('new-notebook-submit').click();
      await expect(page.getByTestId('notebooks-list')).toContainText(nb2Title);

      const nbs = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
      nb2Id = nbs.find((n) => n.title === nb2Title)!.id;

      await page.getByTestId('create-section-btn').click();
      await page.getByTestId('new-section-input').fill(sec2Title);
      await page.getByTestId('new-section-submit').click();
      await expect(page.getByTestId('sections-list')).toContainText(sec2Title);

      const sections = await ipcBridge.invoke<SectionDto[]>('list_sections', {
        notebook_id: nb2Id,
      });
      const sec2 = sections.find((s) => s.title === sec2Title)!;

      const secBadge = page.getByTestId(`section-item-${sec2.id}`);
      await secBadge.hover();
      await page.getByTestId(`delete-section-${sec2.id}`).click();
      await expect(page.getByTestId(`section-item-${sec2.id}`)).toHaveCount(0);

      const nbRow = page.getByTestId(`notebook-item-${nb2Id}`);
      await nbRow.hover();
      await page.getByTestId(`delete-notebook-${nb2Id}`).click();
      await expect(page.getByTestId(`notebook-item-${nb2Id}`)).toHaveCount(0);

      const remaining = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
      expect(remaining.some((n) => n.id === nb2Id)).toBe(false);
      nb2Id = null;
    } finally {
      if (nb2Id) {
        await ipcBridge.invoke('delete_notebook', { id: nb2Id }).catch(() => {});
      }
    }
  });

  // --------------------------------------------------------------------------
  // F06 — FTS5 Full-Text Search & Page Tags (5 tests)
  // --------------------------------------------------------------------------

  test('[T1-F06-01] Full-text search finds note by body text and highlights snippet match', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('fts');
    const nbTitle = `SearchHost-${uid}`;
    const token = `quantumLattice${uid.replace(/[^a-zA-Z0-9]/g, '')}`;
    let nbId: string | null = null;

    try {
      await page.getByTestId('create-notebook-btn').click();
      await page.getByTestId('new-notebook-input').fill(nbTitle);
      await page.getByTestId('new-notebook-submit').click();
      await expect(page.getByTestId('notebooks-list')).toContainText(nbTitle);

      const nbs = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
      nbId = nbs.find((n) => n.title === nbTitle)!.id;
      const sections = await ipcBridge.invoke<SectionDto[]>('list_sections', {
        notebook_id: nbId,
      });
      const pages = await ipcBridge.invoke<PageSummaryDto[]>('list_pages', {
        section_id: sections[0].id,
      });
      const pageId = pages[0].id;

      await page.getByTestId('page-title-input').fill(`Physics-${uid}`);
      const prose = page.locator('.ProseMirror');
      await prose.click();
      await prose.type(`Observing ${token} harmonic resonance inside SQLite FTS5.`);
      await expect(page.getByTestId('page-save-status')).toHaveText('Saved');

      await page.getByTestId('notes-search-input').fill(token);
      const resultCard = page.getByTestId(`search-result-${pageId}`);
      await expect(resultCard).toBeVisible();
      await expect(resultCard).toContainText(`Physics-${uid}`);
      await expect(resultCard.locator('mark')).toContainText(new RegExp(token, 'i'));
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T1-F06-02] Full-text search finds a note by title and navigates across notebooks', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('jump');
    const nbTitle = `JumpNB-${uid}`;
    const targetTitle = `CrossJump${uid.replace(/[^a-zA-Z0-9]/g, '')}`;
    let nbId: string | null = null;

    try {
      const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
        title: nbTitle,
      });
      nbId = nb.id;
      const sec = await ipcBridge.invoke<SectionDto>('create_section', {
        notebook_id: nb.id,
        title: 'RemoteSection',
      });
      const created = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: sec.id,
        title: targetTitle,
        plain_text: 'Cross-notebook navigation target body',
      });

      await page.getByTestId('notes-search-input').fill(targetTitle);
      const card = page.getByTestId(`search-result-${created.id}`);
      await expect(card).toBeVisible();
      await card.click();

      await expect(page.getByTestId('page-title-input')).toHaveValue(targetTitle);
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T1-F06-03] Add and remove Page Tags and sync into tags-filter-list', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('tag');
    const nbTitle = `TagHost-${uid}`;
    const tagName = `arch-${uid}`;
    let nbId: string | null = null;

    try {
      await page.getByTestId('create-notebook-btn').click();
      await page.getByTestId('new-notebook-input').fill(nbTitle);
      await page.getByTestId('new-notebook-submit').click();
      await expect(page.getByTestId('notebooks-list')).toContainText(nbTitle);

      const nbs = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
      nbId = nbs.find((n) => n.title === nbTitle)!.id;

      const tagInput = page.getByTestId('page-tag-input');
      await tagInput.fill(tagName);
      await tagInput.press('Enter');

      await expect(page.getByTestId(`page-tag-chip-${tagName}`)).toBeVisible();
      await expect(page.getByTestId(`tag-filter-${tagName}`)).toBeVisible();

      await page.getByTestId(`remove-page-tag-${tagName}`).click();
      await expect(page.getByTestId(`page-tag-chip-${tagName}`)).toHaveCount(0);
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T1-F06-04] Tag filtering isolates matching pages and clear-tag-filter-btn restores tree view', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('flt');
    const nbTitle = `FilterHost-${uid}`;
    const tagName = `alpha-${uid}`;
    let nbId: string | null = null;

    try {
      await page.getByTestId('create-notebook-btn').click();
      await page.getByTestId('new-notebook-input').fill(nbTitle);
      await page.getByTestId('new-notebook-submit').click();
      await expect(page.getByTestId('notebooks-list')).toContainText(nbTitle);

      const nbs = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
      nbId = nbs.find((n) => n.title === nbTitle)!.id;
      const sections = await ipcBridge.invoke<SectionDto[]>('list_sections', {
        notebook_id: nbId,
      });
      const pagesA = await ipcBridge.invoke<PageSummaryDto[]>('list_pages', {
        section_id: sections[0].id,
      });
      const pageA = pagesA[0];

      await page.getByTestId('page-title-input').fill(`Tagged-${uid}`);
      await expect(page.getByTestId('page-save-status')).toHaveText('Saved');
      await page.getByTestId('page-tag-input').fill(tagName);
      await page.getByTestId('page-tag-input').press('Enter');
      await expect(page.getByTestId(`page-tag-chip-${tagName}`)).toBeVisible();

      // Create Page B without the tag
      await page.getByTestId('create-page-btn').click();
      await page.getByTestId('page-title-input').fill(`Untagged-${uid}`);
      await expect(page.getByTestId('page-save-status')).toHaveText('Saved');
      const pagesAll = await ipcBridge.invoke<PageSummaryDto[]>('list_pages', {
        section_id: sections[0].id,
      });
      const pageB = pagesAll.find((p) => p.title === `Untagged-${uid}`)!;

      await page.getByTestId(`tag-filter-${tagName}`).click();
      await expect(page.getByTestId('notes-search-results')).toBeVisible();
      await expect(page.getByTestId(`search-result-${pageA.id}`)).toBeVisible();
      await expect(page.getByTestId(`search-result-${pageB.id}`)).toHaveCount(0);

      await page.getByTestId('clear-tag-filter-btn').click();
      await expect(page.getByTestId('pages-tree')).toBeVisible();
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T1-F06-05] FTS5 indexes assigned page tags so searching by tag name returns the tagged page', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('ztag');
    const nbTitle = `TagFtsHost-${uid}`;
    const tagToken = `zephyrtag${uid.replace(/[^a-zA-Z0-9]/g, '')}`;
    let nbId: string | null = null;

    try {
      await page.getByTestId('create-notebook-btn').click();
      await page.getByTestId('new-notebook-input').fill(nbTitle);
      await page.getByTestId('new-notebook-submit').click();
      await expect(page.getByTestId('notebooks-list')).toContainText(nbTitle);

      const nbs = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
      nbId = nbs.find((n) => n.title === nbTitle)!.id;
      const sections = await ipcBridge.invoke<SectionDto[]>('list_sections', {
        notebook_id: nbId,
      });
      const pages = await ipcBridge.invoke<PageSummaryDto[]>('list_pages', {
        section_id: sections[0].id,
      });
      const pageId = pages[0].id;

      await page.getByTestId('page-tag-input').fill(tagToken);
      await page.getByTestId('page-tag-input').press('Enter');
      await expect(page.getByTestId(`page-tag-chip-${tagToken}`)).toBeVisible();

      await page.getByTestId('notes-search-input').fill(tagToken);
      await expect(page.getByTestId(`search-result-${pageId}`)).toBeVisible();
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  // --------------------------------------------------------------------------
  // F07 — TipTap Rich Block Editor & Inline AI Hooks (5 tests)
  // --------------------------------------------------------------------------

  test('[T1-F07-01] TipTap toolbar inserts Heading and Checklist blocks and persists across reload', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('tt');
    const nbTitle = `TipTapPersist-${uid}`;
    let nbId: string | null = null;

    try {
      await page.getByTestId('create-notebook-btn').click();
      await page.getByTestId('new-notebook-input').fill(nbTitle);
      await page.getByTestId('new-notebook-submit').click();
      await expect(page.getByTestId('notebooks-list')).toContainText(nbTitle);

      const nbs = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
      nbId = nbs.find((n) => n.title === nbTitle)!.id;

      const prose = page.locator('.ProseMirror');
      await prose.click();
      await page.getByTestId('toolbar-h1').click();
      await prose.type(`Sprint Heading ${uid}`);
      await page.keyboard.press('Enter');

      await page.getByTestId('toolbar-checklist').click();
      await prose.type(`Ship task ${uid}`);

      const checkbox = prose.locator('ul[data-type="taskList"] input[type="checkbox"]').first();
      await checkbox.click();
      await expect(checkbox).toBeChecked();
      await expect(page.getByTestId('page-save-status')).toHaveText('Saved');

      await page.reload();
      await page.getByTestId('nav-notes').waitFor({ state: 'visible' });
      await page.getByTestId(`notebook-item-${nbId}`).locator('button').first().click();

      const reloadedProse = page.locator('.ProseMirror');
      await expect(reloadedProse.locator('h1')).toContainText(`Sprint Heading ${uid}`);
      await expect(reloadedProse.locator('ul[data-type="taskList"]')).toContainText(
        `Ship task ${uid}`,
      );
      await expect(
        reloadedProse.locator('ul[data-type="taskList"] input[type="checkbox"]').first(),
      ).toBeChecked();
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T1-F07-02] TipTap toolbar inserts a 3x3 Table and Code Block', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('tbl');
    const nbTitle = `TableCode-${uid}`;
    let nbId: string | null = null;

    try {
      await page.getByTestId('create-notebook-btn').click();
      await page.getByTestId('new-notebook-input').fill(nbTitle);
      await page.getByTestId('new-notebook-submit').click();
      await expect(page.getByTestId('notebooks-list')).toContainText(nbTitle);

      const nbs = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
      nbId = nbs.find((n) => n.title === nbTitle)!.id;

      const prose = page.locator('.ProseMirror');
      await prose.click();
      await page.getByTestId('toolbar-table').click();

      const table = prose.locator('table');
      await expect(table).toBeVisible();
      await expect(table.locator('tr')).toHaveCount(3);
      await expect(table.locator('th')).toHaveCount(3);
      await expect(table.locator('td')).toHaveCount(6);

      // Move to a fresh page for clean code-block insertion
      await page.getByTestId('create-page-btn').click();
      await prose.click();
      await page.getByTestId('toolbar-code-block').click();
      await prose.type('const prism = true;');
      await expect(prose.locator('pre code')).toContainText('const prism = true;');
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T1-F07-03] TipTap inserts custom Callout block and switches variants', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('cal');
    const nbTitle = `Callout-${uid}`;
    let nbId: string | null = null;

    try {
      await page.getByTestId('create-notebook-btn').click();
      await page.getByTestId('new-notebook-input').fill(nbTitle);
      await page.getByTestId('new-notebook-submit').click();
      await expect(page.getByTestId('notebooks-list')).toContainText(nbTitle);

      const nbs = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
      nbId = nbs.find((n) => n.title === nbTitle)!.id;

      const prose = page.locator('.ProseMirror');
      await prose.click();
      await prose.type('Callout content');
      await page.getByTestId('toolbar-callout').click();

      const callout = prose.getByTestId('callout-node');
      await expect(callout).toBeVisible();
      await expect(callout).toHaveAttribute('data-callout-variant', 'info');

      await callout.getByTestId('callout-variant-warning').click();
      await expect(callout).toHaveAttribute('data-callout-variant', 'warning');

      await callout.getByTestId('callout-variant-tip').click();
      await expect(callout).toHaveAttribute('data-callout-variant', 'tip');

      await callout.getByTestId('callout-variant-danger').click();
      await expect(callout).toHaveAttribute('data-callout-variant', 'danger');
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T1-F07-04] TipTap slash command menu opens, filters items, and inserts warning Callout', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('slsh');
    const nbTitle = `Slash-${uid}`;
    let nbId: string | null = null;

    try {
      await page.getByTestId('create-notebook-btn').click();
      await page.getByTestId('new-notebook-input').fill(nbTitle);
      await page.getByTestId('new-notebook-submit').click();
      await expect(page.getByTestId('notebooks-list')).toContainText(nbTitle);

      const nbs = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
      nbId = nbs.find((n) => n.title === nbTitle)!.id;

      const prose = page.locator('.ProseMirror');
      await prose.click();
      await prose.type('/warning');

      const slashMenu = page.getByTestId('slash-command-menu');
      await expect(slashMenu).toBeVisible();
      await page.getByTestId('slash-item-callout-warning').click();

      const callout = prose.getByTestId('callout-node');
      await expect(callout).toBeVisible();
      await expect(callout).toHaveAttribute('data-callout-variant', 'warning');
      await expect(prose).not.toContainText('/warning');
      await expect(slashMenu).toHaveCount(0);
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T1-F07-05] Selection Bubble Menu exposes Inline AI actions and handles action without console errors', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('iai');
    const nbTitle = `InlineAI-${uid}`;
    let nbId: string | null = null;

    try {
      await page.getByTestId('create-notebook-btn').click();
      await page.getByTestId('new-notebook-input').fill(nbTitle);
      await page.getByTestId('new-notebook-submit').click();
      await expect(page.getByTestId('notebooks-list')).toContainText(nbTitle);

      const nbs = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
      nbId = nbs.find((n) => n.title === nbTitle)!.id;

      const prose = page.locator('.ProseMirror');
      await prose.click();
      await prose.type('Summarize the hybrid cloud and local AI architecture plan.');
      await page.keyboard.press('Control+KeyA');

      const bubble = page.getByTestId('editor-bubble-menu');
      await expect(bubble).toBeVisible();
      await expect(page.getByTestId('inline-ai-rewrite')).toBeVisible();
      await expect(page.getByTestId('inline-ai-summarize')).toBeVisible();
      await expect(page.getByTestId('inline-ai-extract-todos')).toBeVisible();

      await page.getByTestId('inline-ai-summarize').click();
      await expect(page.getByTestId('inline-ai-notice')).toBeVisible();
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  // --------------------------------------------------------------------------
  // F08 — JSON & Markdown Notes Export (5 tests)
  // --------------------------------------------------------------------------

  test('[T1-F08-01] Export Modal opens from active page and generates Markdown preview for page scope', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('exp1');
    const nbTitle = `ExpMD-${uid}`;
    const pageTitle = `Architecture-${uid}`;
    let nbId: string | null = null;

    try {
      await page.getByTestId('create-notebook-btn').click();
      await page.getByTestId('new-notebook-input').fill(nbTitle);
      await page.getByTestId('new-notebook-submit').click();
      await expect(page.getByTestId('notebooks-list')).toContainText(nbTitle);

      const nbs = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
      nbId = nbs.find((n) => n.title === nbTitle)!.id;

      await page.getByTestId('page-title-input').fill(pageTitle);
      const prose = page.locator('.ProseMirror');
      await prose.click();
      await prose.type(`Export body content ${uid}`);
      await expect(page.getByTestId('page-save-status')).toHaveText('Saved');

      await page.getByTestId('open-export-modal-btn').click();
      await expect(page.getByTestId('export-modal')).toBeVisible();

      const preview = page.getByTestId('export-preview');
      await expect(preview).toContainText(`# ${pageTitle}`);
      await expect(preview).toContainText(`Export body content ${uid}`);
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T1-F08-02] Switching Export Modal format to JSON produces valid parseable JSON with page title', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('exp2');
    const nbTitle = `ExpJSON-${uid}`;
    const pageTitle = `JsonPage-${uid}`;
    let nbId: string | null = null;

    try {
      await page.getByTestId('create-notebook-btn').click();
      await page.getByTestId('new-notebook-input').fill(nbTitle);
      await page.getByTestId('new-notebook-submit').click();
      await expect(page.getByTestId('notebooks-list')).toContainText(nbTitle);

      const nbs = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
      nbId = nbs.find((n) => n.title === nbTitle)!.id;

      await page.getByTestId('page-title-input').fill(pageTitle);
      await expect(page.getByTestId('page-save-status')).toHaveText('Saved');

      await page.getByTestId('open-export-modal-btn').click();
      await page.getByTestId('export-format-json').click();

      const preview = page.getByTestId('export-preview');
      await expect(preview).toContainText(pageTitle);
      const rawJson = await preview.innerText();
      const parsed = JSON.parse(rawJson) as {
        scope: string;
        page?: { title: string };
      };
      expect(parsed.scope).toBe('page');
      expect(parsed.page?.title).toBe(pageTitle);
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T1-F08-03] Switching Export Modal scope to section includes all pages in the active section', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('exp3');
    const nbTitle = `ExpSec-${uid}`;
    const p1Title = `SecPageOne-${uid}`;
    const p2Title = `SecPageTwo-${uid}`;
    let nbId: string | null = null;

    try {
      await page.getByTestId('create-notebook-btn').click();
      await page.getByTestId('new-notebook-input').fill(nbTitle);
      await page.getByTestId('new-notebook-submit').click();
      await expect(page.getByTestId('notebooks-list')).toContainText(nbTitle);

      const nbs = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
      nbId = nbs.find((n) => n.title === nbTitle)!.id;

      await page.getByTestId('page-title-input').fill(p1Title);
      await expect(page.getByTestId('page-save-status')).toHaveText('Saved');

      await page.getByTestId('create-page-btn').click();
      await page.getByTestId('page-title-input').fill(p2Title);
      await expect(page.getByTestId('page-save-status')).toHaveText('Saved');

      await page.getByTestId('open-export-modal-btn').click();
      await page.getByTestId('export-scope-section').click();

      const preview = page.getByTestId('export-preview');
      await expect(preview).toContainText(p1Title);
      await expect(preview).toContainText(p2Title);

      await page.getByTestId('export-format-json').click();
      await expect(preview).toContainText('"scope": "section"');
      const parsed = JSON.parse(await preview.innerText()) as { scope: string };
      expect(parsed.scope).toBe('section');
      expect(await preview.innerText()).toContain(p1Title);
      expect(await preview.innerText()).toContain(p2Title);
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T1-F08-04] Switching Export Modal scope to notebook includes sections and pages across the notebook', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('exp4');
    const nbTitle = `ExpNB-${uid}`;
    const sec2Title = `DesignSec-${uid}`;
    const page2Title = `DesignSpec-${uid}`;
    let nbId: string | null = null;

    try {
      await page.getByTestId('create-notebook-btn').click();
      await page.getByTestId('new-notebook-input').fill(nbTitle);
      await page.getByTestId('new-notebook-submit').click();
      await expect(page.getByTestId('notebooks-list')).toContainText(nbTitle);

      const nbs = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
      nbId = nbs.find((n) => n.title === nbTitle)!.id;

      await page.getByTestId('create-section-btn').click();
      await page.getByTestId('new-section-input').fill(sec2Title);
      await page.getByTestId('new-section-submit').click();
      await expect(page.getByTestId('sections-list')).toContainText(sec2Title);

      await page.getByTestId('page-title-input').fill(page2Title);
      await expect(page.getByTestId('page-save-status')).toHaveText('Saved');

      await page.getByTestId('open-export-modal-btn').click();
      await page.getByTestId('export-scope-notebook').click();

      const preview = page.getByTestId('export-preview');
      await expect(preview).toContainText(nbTitle);
      await expect(preview).toContainText(sec2Title);
      await expect(preview).toContainText(page2Title);

      await page.getByTestId('export-format-json').click();
      await expect(preview).toContainText('"scope": "notebook"');
      const parsed = JSON.parse(await preview.innerText()) as {
        scope: string;
        notebook?: { title: string };
      };
      expect(parsed.scope).toBe('notebook');
      expect(parsed.notebook?.title).toBe(nbTitle);
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T1-F08-05] export_notes IPC exports GFM Markdown blocks and Export Modal closes cleanly', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('exp5');
    let nbId: string | null = null;

    try {
      const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
        title: `GfmNB-${uid}`,
      });
      nbId = nb.id;
      const sec = await ipcBridge.invoke<SectionDto>('create_section', {
        notebook_id: nb.id,
        title: 'GFM',
      });

      const richDoc = {
        type: 'doc',
        content: [
          {
            type: 'heading',
            attrs: { level: 2 },
            content: [{ type: 'text', text: 'Overview' }],
          },
          {
            type: 'taskList',
            content: [
              {
                type: 'taskItem',
                attrs: { checked: false },
                content: [
                  { type: 'paragraph', content: [{ type: 'text', text: 'Todo item' }] },
                ],
              },
            ],
          },
          {
            type: 'codeBlock',
            attrs: { language: 'rust' },
            content: [{ type: 'text', text: 'fn main() {}' }],
          },
          {
            type: 'callout',
            attrs: { variant: 'info' },
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: 'Note body' }] },
            ],
          },
          {
            type: 'table',
            content: [
              {
                type: 'tableRow',
                content: [
                  {
                    type: 'tableHeader',
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'ColA' }] }],
                  },
                  {
                    type: 'tableHeader',
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'ColB' }] }],
                  },
                ],
              },
              {
                type: 'tableRow',
                content: [
                  {
                    type: 'tableCell',
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Val1' }] }],
                  },
                  {
                    type: 'tableCell',
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Val2' }] }],
                  },
                ],
              },
            ],
          },
        ],
      };

      const richPage = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: sec.id,
        title: `GFMPage-${uid}`,
        content_json: JSON.stringify(richDoc),
        plain_text: 'Overview Todo item fn main() {} Note body ColA ColB Val1 Val2',
      });

      const exported = await ipcBridge.invoke<ExportResultDto>('export_notes', {
        scope: 'page',
        id: richPage.id,
        format: 'markdown',
      });

      expect(exported.content).toContain(`# GFMPage-${uid}`);
      expect(exported.content).toContain('## Overview');
      expect(exported.content).toContain('- [ ] Todo item');
      expect(exported.content).toContain('```rust');
      expect(exported.content).toContain('> [!NOTE]');
      expect(exported.content).toContain('| ColA | ColB |');
      expect(exported.content).toContain('| --- | --- |');

      // Also verify modal open -> close button works cleanly
      await page.getByTestId('open-export-modal-btn').click();
      await expect(page.getByTestId('export-modal')).toBeVisible();
      await page.getByTestId('export-close-btn').click();
      await expect(page.getByTestId('export-modal')).toHaveCount(0);
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });
});
