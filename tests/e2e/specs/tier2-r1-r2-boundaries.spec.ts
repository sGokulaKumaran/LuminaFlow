import { expect, test } from '../harness/fixtures.ts';
import type { Page } from '@playwright/test';

function uniqueId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

interface IpcErrorResult {
  rejected: boolean;
  code?: string;
  message?: string;
}

async function invokeExpectError(
  page: Page,
  cmd: string,
  args: Record<string, unknown> = {},
): Promise<IpcErrorResult> {
  return page.evaluate(
    async ({ command, payload }) => {
      const w = window as unknown as {
        __TAURI_INTERNALS__?: {
          invoke: (c: string, a?: Record<string, unknown>) => Promise<unknown>;
        };
      };
      if (!w.__TAURI_INTERNALS__) {
        throw new Error('__TAURI_INTERNALS__ is not available');
      }
      try {
        await w.__TAURI_INTERNALS__.invoke(command, payload);
        return { rejected: false };
      } catch (err) {
        if (typeof err === 'object' && err !== null) {
          const obj = err as Record<string, unknown>;
          return {
            rejected: true,
            code: obj.code !== undefined ? String(obj.code) : undefined,
            message: obj.message !== undefined ? String(obj.message) : String(err),
          };
        }
        return { rejected: true, message: String(err) };
      }
    },
    { command: cmd, payload: args },
  );
}

interface AppSettingsDto {
  theme: 'dark' | 'light';
  enable_local_models: boolean;
  enable_only_local_models: boolean;
  due_soon_minutes: number;
  quiet_hours_enabled: boolean;
  quiet_hours_start: string;
  quiet_hours_end: string;
  llama_server_port: number;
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

interface NoteSearchResultDto {
  page_id: string;
  section_id: string;
  notebook_id: string;
  title: string;
  snippet: string;
  tags: string[];
}

interface ExportResultDto {
  content: string;
  saved_path: string | null;
}

test.describe('Tier 2 — R1 & R2 Boundaries, Validation & Negative Cases (F01–F08)', () => {
  // --------------------------------------------------------------------------
  // F01 Boundaries & Negative Cases (5 tests)
  // --------------------------------------------------------------------------

  test('[T2-F01-01] update_settings rejects invalid theme value and preserves persisted theme', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const before = await ipcBridge.invoke<AppSettingsDto>('get_settings');

    const err = await invokeExpectError(page, 'update_settings', {
      patch: { theme: 'sepia' },
    });
    expect(err.rejected).toBe(true);
    expect(err.code).toBe('VALIDATION_ERROR');

    const after = await ipcBridge.invoke<AppSettingsDto>('get_settings');
    expect(after.theme).toBe(before.theme);
  });

  test('[T2-F01-02] update_settings rejects out-of-range llama_server_port (0 and 70000)', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const before = await ipcBridge.invoke<AppSettingsDto>('get_settings');

    const errZero = await invokeExpectError(page, 'update_settings', {
      patch: { llama_server_port: 0 },
    });
    expect(errZero.rejected).toBe(true);
    expect(errZero.code).toBe('VALIDATION_ERROR');

    const errHigh = await invokeExpectError(page, 'update_settings', {
      patch: { llama_server_port: 70000 },
    });
    expect(errHigh.rejected).toBe(true);

    const after = await ipcBridge.invoke<AppSettingsDto>('get_settings');
    expect(after.llama_server_port).toBe(before.llama_server_port);
  });

  test('[T2-F01-03] update_settings rejects negative due_soon_minutes (-1) and malformed quiet_hours times', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const before = await ipcBridge.invoke<AppSettingsDto>('get_settings');

    const errDue = await invokeExpectError(page, 'update_settings', {
      patch: { due_soon_minutes: -1 },
    });
    expect(errDue.rejected).toBe(true);

    const errStart = await invokeExpectError(page, 'update_settings', {
      patch: { quiet_hours_start: '25:99' },
    });
    expect(errStart.rejected).toBe(true);
    expect(errStart.code).toBe('VALIDATION_ERROR');

    const errEnd = await invokeExpectError(page, 'update_settings', {
      patch: { quiet_hours_end: '9:00' },
    });
    expect(errEnd.rejected).toBe(true);
    expect(errEnd.code).toBe('VALIDATION_ERROR');

    const after = await ipcBridge.invoke<AppSettingsDto>('get_settings');
    expect(after.due_soon_minutes).toBe(before.due_soon_minutes);
    expect(after.quiet_hours_start).toBe(before.quiet_hours_start);
    expect(after.quiet_hours_end).toBe(before.quiet_hours_end);
  });

  test('[T2-F01-04] update_settings accepts 24h boundary times (00:00, 23:59) and ports (1024, 65535)', async ({
    lumina,
    ipcBridge,
  }) => {
    await lumina.goto();
    const original = await ipcBridge.invoke<AppSettingsDto>('get_settings');

    try {
      const low = await ipcBridge.invoke<AppSettingsDto>('update_settings', {
        patch: {
          quiet_hours_start: '00:00',
          quiet_hours_end: '23:59',
          llama_server_port: 1024,
          due_soon_minutes: 0,
        },
      });
      expect(low.quiet_hours_start).toBe('00:00');
      expect(low.quiet_hours_end).toBe('23:59');
      expect(low.llama_server_port).toBe(1024);
      expect(low.due_soon_minutes).toBe(0);

      const high = await ipcBridge.invoke<AppSettingsDto>('update_settings', {
        patch: { llama_server_port: 65535 },
      });
      expect(high.llama_server_port).toBe(65535);
    } finally {
      await ipcBridge.invoke('update_settings', {
        patch: {
          quiet_hours_start: original.quiet_hours_start,
          quiet_hours_end: original.quiet_hours_end,
          llama_server_port: original.llama_server_port,
          due_soon_minutes: original.due_soon_minutes,
        },
      });
    }
  });

  test('[T2-F01-05] Unknown IPC command fails gracefully with structured error and zero console/page errors', async ({
    lumina,
    page,
  }) => {
    await lumina.goto();
    const err = await invokeExpectError(page, 'nonexistent_command_xyz', { foo: 1 });
    expect(err.rejected).toBe(true);
    expect(err.code === 'UNKNOWN_COMMAND' || /unknown|not found/i.test(err.message ?? '')).toBe(
      true,
    );
    await expect(page.getByTestId('workspace-notes')).toBeVisible();
  });

  // --------------------------------------------------------------------------
  // F02 Boundaries & Negative Cases (5 tests)
  // --------------------------------------------------------------------------

  test('[T2-F02-01] Rapid consecutive theme-toggle clicks settle deterministically with DOM matching settings', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    try {
      await ipcBridge.invoke('update_settings', { patch: { theme: 'dark' } });
      await page.reload();
      await page.getByTestId('nav-notes').waitFor({ state: 'visible' });

      const toggle = page.getByTestId('theme-toggle');
      await toggle.click();
      await toggle.click();
      await toggle.click();

      await expect
        .poll(async () => (await ipcBridge.invoke<AppSettingsDto>('get_settings')).theme)
        .toBe('light');

      const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      expect(bg).toBe('rgb(248, 250, 252)');
    } finally {
      await ipcBridge.invoke('update_settings', { patch: { theme: 'dark' } });
    }
  });

  test('[T2-F02-02] Minimum window viewport (960x640) preserves theme tokens without horizontal overflow', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await page.setViewportSize({ width: 960, height: 640 });
    await lumina.goto();
    try {
      await ipcBridge.invoke('update_settings', { patch: { theme: 'dark' } });
      await page.reload();
      await page.getByTestId('nav-notes').waitFor({ state: 'visible' });

      const darkMetrics = await page.evaluate(() => ({
        bg: getComputedStyle(document.body).backgroundColor,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(darkMetrics.bg).toBe('rgb(20, 20, 19)');
      expect(darkMetrics.scrollWidth).toBeLessThanOrEqual(darkMetrics.clientWidth);

      await lumina.toggleTheme();
      await expect
        .poll(() =>
          page.evaluate(() => getComputedStyle(document.body).backgroundColor),
        )
        .toBe('rgb(248, 250, 252)');

      const lightOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      );
      expect(lightOverflow).toBe(true);
    } finally {
      await ipcBridge.invoke('update_settings', { patch: { theme: 'dark' } });
    }
  });

  test('[T2-F02-03] Switching theme while ai-slide-over or command-palette is open preserves visibility', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    try {
      await ipcBridge.invoke('update_settings', { patch: { theme: 'dark' } });
      await page.reload();
      await page.getByTestId('nav-notes').waitFor({ state: 'visible' });

      await lumina.toggleAiSlideOver();
      await expect(page.getByTestId('ai-slide-over')).toBeVisible();

      await lumina.toggleCommandPalette();
      await expect(page.getByTestId('command-palette')).toBeVisible();
      await page.getByTestId('command-item-toggle-theme').click();

      await expect(page.getByTestId('command-palette')).toBeHidden();
      await expect(page.getByTestId('ai-slide-over')).toBeVisible();
      await expect
        .poll(() =>
          page.evaluate(() => getComputedStyle(document.body).backgroundColor),
        )
        .toBe('rgb(248, 250, 252)');
    } finally {
      await ipcBridge.invoke('update_settings', { patch: { theme: 'dark' } });
    }
  });

  test('[T2-F02-04] Theme stays synchronized across all 4 workspace modes after toggling', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    try {
      await ipcBridge.invoke('update_settings', { patch: { theme: 'dark' } });
      await page.reload();
      await page.getByTestId('nav-notes').waitFor({ state: 'visible' });

      await lumina.toggleTheme();
      const modes: Array<'notes' | 'todo' | 'chat' | 'settings'> = [
        'notes',
        'todo',
        'chat',
        'settings',
      ];
      for (const mode of modes) {
        await lumina.navigate(mode);
        await expect(page.getByTestId(`workspace-${mode}`)).toBeVisible();
        const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
        expect(bg).toBe('rgb(248, 250, 252)');
      }
    } finally {
      await ipcBridge.invoke('update_settings', { patch: { theme: 'dark' } });
    }
  });

  test('[T2-F02-05] Reloading after toggling theme via CommandPalette preserves persisted state', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    try {
      await ipcBridge.invoke('update_settings', { patch: { theme: 'dark' } });
      await page.reload();
      await page.getByTestId('nav-notes').waitFor({ state: 'visible' });

      await lumina.toggleCommandPalette();
      await page.getByTestId('command-item-toggle-theme').click();
      await expect
        .poll(async () => (await ipcBridge.invoke<AppSettingsDto>('get_settings')).theme)
        .toBe('light');

      await page.reload();
      await page.getByTestId('nav-notes').waitFor({ state: 'visible' });
      const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      expect(bg).toBe('rgb(248, 250, 252)');
      expect((await ipcBridge.invoke<AppSettingsDto>('get_settings')).theme).toBe('light');
    } finally {
      await ipcBridge.invoke('update_settings', { patch: { theme: 'dark' } });
    }
  });

  // --------------------------------------------------------------------------
  // F03 Boundaries & Negative Cases (5 tests)
  // --------------------------------------------------------------------------

  test('[T2-F03-01] LuminaLogo renders without clipping or zero-dimension collapse at 960x640 viewport', async ({
    lumina,
    page,
  }) => {
    await page.setViewportSize({ width: 960, height: 640 });
    await lumina.goto();
    const logo = page.getByTestId('lumina-logo');
    await expect(logo).toBeVisible();
    const box = await logo.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.width).toBeGreaterThanOrEqual(20);
    expect(box!.height).toBeGreaterThanOrEqual(20);
  });

  test('[T2-F03-02] Simultaneous LuminaLogo instances use unique <defs> gradient IDs without collision', async ({
    lumina,
    page,
  }) => {
    await lumina.goto();
    await lumina.navigate('chat');
    await lumina.toggleAiSlideOver();
    await expect(page.getByTestId('lumina-logo')).toBeVisible();
    await expect(page.getByTestId('chat-lumina-logo')).toBeVisible();
    await expect(page.getByTestId('ai-panel-lumina-logo')).toBeVisible();

    const idCheck = await page.evaluate(() => {
      const svgs = [
        document.querySelector('[data-testid="lumina-logo"]'),
        document.querySelector('[data-testid="chat-lumina-logo"]'),
        document.querySelector('[data-testid="ai-panel-lumina-logo"]'),
      ].filter((el): el is Element => el !== null);
      const ids: string[] = [];
      for (const svg of svgs) {
        svg.querySelectorAll('defs [id]').forEach((node) => {
          if (node.id) ids.push(node.id);
        });
      }
      return {
        svgCount: svgs.length,
        totalIds: ids.length,
        uniqueIds: new Set(ids).size,
      };
    });

    expect(idCheck.svgCount).toBe(3);
    expect(idCheck.totalIds).toBeGreaterThan(0);
    expect(idCheck.uniqueIds).toBe(idCheck.totalIds);
  });

  test('[T2-F03-03] LuminaLogo retains valid data-state when toggling Ctrl+J drawer across modes', async ({
    lumina,
    page,
  }) => {
    await lumina.goto();
    const validStates = ['idle', 'thinking', 'streaming'];

    for (const mode of ['notes', 'todo', 'chat'] as const) {
      await lumina.navigate(mode);
      await lumina.toggleAiSlideOver();
      await expect(page.getByTestId('ai-slide-over')).toBeVisible();

      const railState = await page.getByTestId('lumina-logo').getAttribute('data-state');
      const panelState = await page
        .getByTestId('ai-panel-lumina-logo')
        .getAttribute('data-state');
      expect(validStates).toContain(railState);
      expect(validStates).toContain(panelState);

      await lumina.toggleAiSlideOver();
      await expect(page.getByTestId('ai-slide-over')).toBeHidden();
    }
  });

  test('[T2-F03-04] LuminaLogo SVG paths contain no NaN/undefined and all url(#...) references resolve', async ({
    lumina,
    page,
  }) => {
    await lumina.goto();
    await lumina.navigate('chat');

    const audit = await page.evaluate(() => {
      const svgs = Array.from(
        document.querySelectorAll('[data-testid="lumina-logo"], [data-testid="chat-lumina-logo"]'),
      );
      const issues: string[] = [];
      for (const svg of svgs) {
        const defsIds = new Set(
          Array.from(svg.querySelectorAll('defs [id]')).map((el) => el.id),
        );
        svg.querySelectorAll('path').forEach((p, idx) => {
          const d = p.getAttribute('d') ?? '';
          if (!d || /NaN|undefined/i.test(d)) {
            issues.push(`invalid path d at ${idx}: ${d}`);
          }
        });
        svg.querySelectorAll('[fill], [stroke]').forEach((el) => {
          for (const attr of ['fill', 'stroke']) {
            const val = el.getAttribute(attr) ?? '';
            const match = /^url\(#(.+)\)$/.exec(val);
            if (match && !defsIds.has(match[1])) {
              issues.push(`missing gradient id ${match[1]}`);
            }
          }
        });
      }
      return { svgCount: svgs.length, issues };
    });

    expect(audit.svgCount).toBe(2);
    expect(audit.issues).toEqual([]);
  });

  test('[T2-F03-05] Switching theme dark <-> light keeps rail and chat LuminaLogo visible with positive bounds', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    try {
      await lumina.navigate('chat');
      for (const target of ['light', 'dark'] as const) {
        await lumina.toggleTheme();
        await expect
          .poll(async () => (await ipcBridge.invoke<AppSettingsDto>('get_settings')).theme)
          .toBe(target);

        const railBox = await page.getByTestId('lumina-logo').boundingBox();
        const chatBox = await page.getByTestId('chat-lumina-logo').boundingBox();
        expect(railBox).not.toBeNull();
        expect(chatBox).not.toBeNull();
        expect(railBox!.width).toBeGreaterThan(0);
        expect(chatBox!.width).toBeGreaterThan(0);
      }
    } finally {
      await ipcBridge.invoke('update_settings', { patch: { theme: 'dark' } });
    }
  });

  // --------------------------------------------------------------------------
  // F04 Boundaries & Negative Cases (5 tests)
  // --------------------------------------------------------------------------

  test('[T2-F04-01] [Edge #14] Ctrl+K and Ctrl+J inside TipTap editor trigger overlays without inserting k or j', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('ed14');
    let nbId: string | null = null;

    try {
      const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
        title: `ShortcutHost-${uid}`,
      });
      nbId = nb.id;
      const sec = await ipcBridge.invoke<SectionDto>('create_section', {
        notebook_id: nb.id,
        title: 'Main',
      });
      await ipcBridge.invoke('create_page', {
        section_id: sec.id,
        title: `ShortcutPage-${uid}`,
      });

      await page.reload();
      await page.getByTestId('nav-notes').waitFor({ state: 'visible' });
      await page.getByTestId(`notebook-item-${nbId}`).locator('button').first().click();

      const prose = page.locator('.ProseMirror');
      await prose.click();
      await prose.type('FocusText');

      await page.keyboard.press('Control+KeyK');
      await expect(page.getByTestId('command-palette')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('command-palette')).toBeHidden();

      await prose.click();
      await page.keyboard.press('Control+KeyJ');
      await expect(page.getByTestId('ai-slide-over')).toBeVisible();
      await page.keyboard.press('Control+KeyJ');
      await expect(page.getByTestId('ai-slide-over')).toBeHidden();

      const text = await prose.innerText();
      expect(text.trim()).toBe('FocusText');
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T2-F04-02] CommandPalette empty query result displays empty-state and handles Enter/Arrows safely', async ({
    lumina,
    page,
  }) => {
    await lumina.goto();
    await lumina.toggleCommandPalette();
    const input = page.getByTestId('command-palette-input');
    await input.fill('zzzz_nonexistent_cmd');

    await expect(page.getByTestId('command-palette')).toContainText('No matching commands');
    await input.press('ArrowDown');
    await input.press('ArrowUp');
    await input.press('Enter');

    await expect(page.getByTestId('command-palette')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('command-palette')).toBeHidden();
  });

  test('[T2-F04-03] Escape closes command-palette first before closing ai-slide-over underneath', async ({
    lumina,
    page,
  }) => {
    await lumina.goto();
    await lumina.toggleAiSlideOver();
    await expect(page.getByTestId('ai-slide-over')).toBeVisible();

    await lumina.toggleCommandPalette();
    await expect(page.getByTestId('command-palette')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.getByTestId('command-palette')).toBeHidden();
    await expect(page.getByTestId('ai-slide-over')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.getByTestId('ai-slide-over')).toBeHidden();
  });

  test('[T2-F04-04] Clicking command-palette backdrop closes modal without mutating active workspace', async ({
    lumina,
    page,
  }) => {
    await lumina.goto();
    await lumina.navigate('todo');
    await expect(page.getByTestId('workspace-todo')).toBeVisible();

    await lumina.toggleCommandPalette();
    const palette = page.getByTestId('command-palette');
    await expect(palette).toBeVisible();

    await palette.click({ position: { x: 10, y: 10 } });
    await expect(palette).toBeHidden();
    await expect(page.getByTestId('workspace-todo')).toBeVisible();
  });

  test('[T2-F04-05] At 960x640 with ai-slide-over open, left rail and drawer do not overlap or clip offscreen', async ({
    lumina,
    page,
  }) => {
    await page.setViewportSize({ width: 960, height: 640 });
    await lumina.goto();
    await lumina.toggleAiSlideOver();
    await expect(page.getByTestId('ai-slide-over')).toBeVisible();

    const railBox = await page.getByTestId('nav-notes').boundingBox();
    const drawerBox = await page.getByTestId('ai-slide-over').boundingBox();
    expect(railBox).not.toBeNull();
    expect(drawerBox).not.toBeNull();
    expect(railBox!.x + railBox!.width).toBeLessThanOrEqual(drawerBox!.x);
    expect(drawerBox!.x + drawerBox!.width).toBeLessThanOrEqual(960);
  });

  // --------------------------------------------------------------------------
  // F05 Boundaries & Negative Cases (5 tests)
  // --------------------------------------------------------------------------

  test('[T2-F05-01] [Edge #2] Deleting parent page cascades to nested subpages, tags, and FTS5 index with zero orphans', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('cas');
    const uniqueBody = `cascadeOrphanCheck${uid.replace(/[^a-zA-Z0-9]/g, '')}`;
    let nbId: string | null = null;

    try {
      const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
        title: `CascadeNB-${uid}`,
      });
      nbId = nb.id;
      const sec = await ipcBridge.invoke<SectionDto>('create_section', {
        notebook_id: nb.id,
        title: 'CascadeSec',
      });
      const parent = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: sec.id,
        title: `Parent-${uid}`,
        plain_text: `${uniqueBody} parent`,
      });
      const child = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: sec.id,
        parent_page_id: parent.id,
        title: `Child-${uid}`,
        plain_text: `${uniqueBody} child`,
      });
      const grandchild = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: sec.id,
        parent_page_id: child.id,
        title: `Grandchild-${uid}`,
        plain_text: `${uniqueBody} grandchild`,
      });

      await ipcBridge.invoke('set_page_tags', { page_id: parent.id, tags: [`tag-${uid}`] });
      await ipcBridge.invoke('set_page_tags', { page_id: child.id, tags: [`tag-${uid}`] });
      await ipcBridge.invoke('set_page_tags', { page_id: grandchild.id, tags: [`tag-${uid}`] });

      const beforeSearch = await ipcBridge.invoke<NoteSearchResultDto[]>('search_notes', {
        query: uniqueBody,
      });
      expect(beforeSearch.length).toBe(3);

      await ipcBridge.invoke('delete_page', { id: parent.id });

      const remaining = await ipcBridge.invoke<PageSummaryDto[]>('list_pages', {
        section_id: sec.id,
      });
      expect(remaining).toEqual([]);

      for (const goneId of [parent.id, child.id, grandchild.id]) {
        const getErr = await invokeExpectError(page, 'get_page', { id: goneId });
        expect(getErr.rejected).toBe(true);
        expect(getErr.code).toBe('NOT_FOUND');
      }

      const afterSearch = await ipcBridge.invoke<NoteSearchResultDto[]>('search_notes', {
        query: uniqueBody,
      });
      expect(afterSearch).toEqual([]);
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T2-F05-02] Deleting section and notebook cascades cleanly to descendants and FTS5 index', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('csec');
    const tok1 = `secOneTok${uid.replace(/[^a-zA-Z0-9]/g, '')}`;
    const tok2 = `secTwoTok${uid.replace(/[^a-zA-Z0-9]/g, '')}`;
    let nbId: string | null = null;

    try {
      const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
        title: `CascadeRoot-${uid}`,
      });
      nbId = nb.id;
      const sec1 = await ipcBridge.invoke<SectionDto>('create_section', {
        notebook_id: nb.id,
        title: 'Sec1',
      });
      const sec2 = await ipcBridge.invoke<SectionDto>('create_section', {
        notebook_id: nb.id,
        title: 'Sec2',
      });
      const p1 = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: sec1.id,
        title: 'P1',
        plain_text: tok1,
      });
      const p2 = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: sec2.id,
        title: 'P2',
        plain_text: tok2,
      });

      await ipcBridge.invoke('delete_section', { id: sec1.id });
      expect(await ipcBridge.invoke<NoteSearchResultDto[]>('search_notes', { query: tok1 })).toEqual(
        [],
      );
      expect(
        (await ipcBridge.invoke<NoteSearchResultDto[]>('search_notes', { query: tok2 })).length,
      ).toBe(1);
      expect((await invokeExpectError(page, 'get_page', { id: p1.id })).code).toBe('NOT_FOUND');

      await ipcBridge.invoke('delete_notebook', { id: nb.id });
      nbId = null;
      expect(await ipcBridge.invoke<NoteSearchResultDto[]>('search_notes', { query: tok2 })).toEqual(
        [],
      );
      expect((await invokeExpectError(page, 'get_page', { id: p2.id })).code).toBe('NOT_FOUND');
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T2-F05-03] update_page rejects self-parent and cyclic descendant parent with VALIDATION_ERROR', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('cyc');
    let nbId: string | null = null;

    try {
      const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
        title: `CycleNB-${uid}`,
      });
      nbId = nb.id;
      const sec = await ipcBridge.invoke<SectionDto>('create_section', {
        notebook_id: nb.id,
        title: 'Sec',
      });
      const pageA = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: sec.id,
        title: 'PageA',
      });
      const pageB = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: sec.id,
        parent_page_id: pageA.id,
        title: 'PageB',
      });

      const selfErr = await invokeExpectError(page, 'update_page', {
        id: pageA.id,
        parent_page_id: pageA.id,
      });
      expect(selfErr.rejected).toBe(true);
      expect(selfErr.code).toBe('VALIDATION_ERROR');

      const cycleErr = await invokeExpectError(page, 'update_page', {
        id: pageA.id,
        parent_page_id: pageB.id,
      });
      expect(cycleErr.rejected).toBe(true);
      expect(cycleErr.code).toBe('VALIDATION_ERROR');
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T2-F05-04] create_notebook/create_section reject whitespace titles and get_page/delete_page reject missing IDs', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('val');
    let nbId: string | null = null;

    try {
      const nbErr = await invokeExpectError(page, 'create_notebook', { title: '   ' });
      expect(nbErr.rejected).toBe(true);
      expect(nbErr.code).toBe('VALIDATION_ERROR');

      const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
        title: `ValidNB-${uid}`,
      });
      nbId = nb.id;

      const secErr = await invokeExpectError(page, 'create_section', {
        notebook_id: nb.id,
        title: '   ',
      });
      expect(secErr.rejected).toBe(true);
      expect(secErr.code).toBe('VALIDATION_ERROR');

      const missingGet = await invokeExpectError(page, 'get_page', { id: 'nonexistent-page-id' });
      expect(missingGet.rejected).toBe(true);
      expect(missingGet.code).toBe('NOT_FOUND');

      const missingDel = await invokeExpectError(page, 'delete_page', {
        id: 'nonexistent-page-id',
      });
      expect(missingDel.rejected).toBe(true);
      expect(missingDel.code).toBe('NOT_FOUND');
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T2-F05-05] Blank/whitespace page title edited in UI falls back safely to Untitled Page on save', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('blank');
    let nbId: string | null = null;

    try {
      await page.getByTestId('create-notebook-btn').click();
      await page.getByTestId('new-notebook-input').fill(`BlankTitleNB-${uid}`);
      await page.getByTestId('new-notebook-submit').click();
      await expect(page.getByTestId('notebooks-list')).toContainText(`BlankTitleNB-${uid}`);

      const nbs = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
      nbId = nbs.find((n) => n.title === `BlankTitleNB-${uid}`)!.id;

      const titleInput = page.getByTestId('page-title-input');
      await titleInput.fill('Temporary Title');
      await expect(page.getByTestId('page-save-status')).toHaveText('Saved');

      await titleInput.fill('   ');
      await expect(page.getByTestId('page-save-status')).toHaveText('Saved');
      await expect(titleInput).toHaveValue('Untitled Page');
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  // --------------------------------------------------------------------------
  // F06 Boundaries & Negative Cases (5 tests)
  // --------------------------------------------------------------------------

  test('[T2-F06-01] [Edge #1] search_notes safely handles empty, whitespace, and punctuation-only queries without FTS5 panic', async ({
    lumina,
    ipcBridge,
  }) => {
    await lumina.goto();
    for (const q of ['', '   ', '+++ --- *** "" ???', '((())) :::']) {
      const res = await ipcBridge.invoke<NoteSearchResultDto[]>('search_notes', { query: q });
      expect(Array.isArray(res)).toBe(true);
      expect(res).toEqual([]);
    }
  });

  test('[T2-F06-02] [Edge #1] search_notes safely handles FTS5 special tokens (C++, foo:bar, OR/AND/NOT/NEAR, *, unclosed paren)', async ({
    lumina,
    ipcBridge,
  }) => {
    await lumina.goto();
    const uid = uniqueId('sp');
    const marker = `cppMarker${uid.replace(/[^a-zA-Z0-9]/g, '')}`;
    let nbId: string | null = null;

    try {
      const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
        title: `SpecialFts-${uid}`,
      });
      nbId = nb.id;
      const sec = await ipcBridge.invoke<SectionDto>('create_section', {
        notebook_id: nb.id,
        title: 'Tokens',
      });
      const created = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: sec.id,
        title: `Special ${marker}`,
        plain_text: `Learning C++ templates and foo:bar namespaces for ${marker}`,
      });

      const cppHits = await ipcBridge.invoke<NoteSearchResultDto[]>('search_notes', {
        query: `C++ ${marker}`,
      });
      expect(cppHits.some((r) => r.page_id === created.id)).toBe(true);

      const colonHits = await ipcBridge.invoke<NoteSearchResultDto[]>('search_notes', {
        query: `foo:bar ${marker}`,
      });
      expect(colonHits.some((r) => r.page_id === created.id)).toBe(true);

      for (const tricky of ['OR AND NOT NEAR', '*', '(unclosed', '"unclosed quote']) {
        const res = await ipcBridge.invoke<NoteSearchResultDto[]>('search_notes', {
          query: tricky,
        });
        expect(Array.isArray(res)).toBe(true);
      }
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T2-F06-03] set_page_tags deduplicates case-insensitively and ignores empty strings', async ({
    lumina,
    ipcBridge,
  }) => {
    await lumina.goto();
    const uid = uniqueId('dedup');
    const tagBase = `Rust${uid.replace(/[^a-zA-Z0-9]/g, '')}`;
    let nbId: string | null = null;

    try {
      const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
        title: `DedupNB-${uid}`,
      });
      nbId = nb.id;
      const sec = await ipcBridge.invoke<SectionDto>('create_section', {
        notebook_id: nb.id,
        title: 'Sec',
      });
      const p = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: sec.id,
        title: 'DedupPage',
      });

      const assigned = await ipcBridge.invoke<string[]>('set_page_tags', {
        page_id: p.id,
        tags: [tagBase, tagBase.toLowerCase(), `  ${tagBase}  `, '', '   '],
      });
      expect(assigned.length).toBe(1);
      expect(assigned[0].toLowerCase()).toBe(tagBase.toLowerCase());
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T2-F06-04] search_notes with notebook_id, tag filter, and limit isolates results strictly', async ({
    lumina,
    ipcBridge,
  }) => {
    await lumina.goto();
    const uid = uniqueId('iso');
    const sharedWord = `isolationWord${uid.replace(/[^a-zA-Z0-9]/g, '')}`;
    const targetTag = `scopeTag${uid.replace(/[^a-zA-Z0-9]/g, '')}`;
    let nb1Id: string | null = null;
    let nb2Id: string | null = null;

    try {
      const nb1 = await ipcBridge.invoke<NotebookDto>('create_notebook', {
        title: `IsoNB1-${uid}`,
      });
      nb1Id = nb1.id;
      const nb2 = await ipcBridge.invoke<NotebookDto>('create_notebook', {
        title: `IsoNB2-${uid}`,
      });
      nb2Id = nb2.id;
      const sec1 = await ipcBridge.invoke<SectionDto>('create_section', {
        notebook_id: nb1.id,
        title: 'S1',
      });
      const sec2 = await ipcBridge.invoke<SectionDto>('create_section', {
        notebook_id: nb2.id,
        title: 'S2',
      });

      const p1a = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: sec1.id,
        title: 'NB1-A',
        plain_text: sharedWord,
      });
      const p1b = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: sec1.id,
        title: 'NB1-B',
        plain_text: sharedWord,
      });
      const p2 = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: sec2.id,
        title: 'NB2-A',
        plain_text: sharedWord,
      });

      await ipcBridge.invoke('set_page_tags', { page_id: p1a.id, tags: [targetTag] });
      await ipcBridge.invoke('set_page_tags', { page_id: p2.id, tags: [targetTag] });

      const nb1Only = await ipcBridge.invoke<NoteSearchResultDto[]>('search_notes', {
        query: sharedWord,
        notebook_id: nb1.id,
      });
      expect(nb1Only.map((r) => r.page_id).sort()).toEqual([p1a.id, p1b.id].sort());

      const nb1Tagged = await ipcBridge.invoke<NoteSearchResultDto[]>('search_notes', {
        query: sharedWord,
        notebook_id: nb1.id,
        tag: targetTag,
      });
      expect(nb1Tagged.map((r) => r.page_id)).toEqual([p1a.id]);

      const limited = await ipcBridge.invoke<NoteSearchResultDto[]>('search_notes', {
        query: sharedWord,
        limit: 1,
      });
      expect(limited.length).toBe(1);
    } finally {
      if (nb1Id) await ipcBridge.invoke('delete_notebook', { id: nb1Id }).catch(() => {});
      if (nb2Id) await ipcBridge.invoke('delete_notebook', { id: nb2Id }).catch(() => {});
    }
  });

  test('[T2-F06-05] Updating page plain_text and removing tags immediately updates pages_fts index', async ({
    lumina,
    ipcBridge,
  }) => {
    await lumina.goto();
    const uid = uniqueId('sync');
    const oldWord = `obsoleteTerm${uid.replace(/[^a-zA-Z0-9]/g, '')}`;
    const newWord = `freshTerm${uid.replace(/[^a-zA-Z0-9]/g, '')}`;
    const oldTag = `oldTag${uid.replace(/[^a-zA-Z0-9]/g, '')}`;
    let nbId: string | null = null;

    try {
      const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
        title: `SyncNB-${uid}`,
      });
      nbId = nb.id;
      const sec = await ipcBridge.invoke<SectionDto>('create_section', {
        notebook_id: nb.id,
        title: 'S',
      });
      const p = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: sec.id,
        title: `SyncPage-${uid}`,
        plain_text: oldWord,
      });
      await ipcBridge.invoke('set_page_tags', { page_id: p.id, tags: [oldTag] });

      expect(
        (await ipcBridge.invoke<NoteSearchResultDto[]>('search_notes', { query: oldWord })).length,
      ).toBe(1);
      expect(
        (await ipcBridge.invoke<NoteSearchResultDto[]>('search_notes', { query: oldTag })).length,
      ).toBe(1);

      await ipcBridge.invoke('update_page', { id: p.id, plain_text: newWord });
      await ipcBridge.invoke('set_page_tags', { page_id: p.id, tags: [] });

      expect(
        await ipcBridge.invoke<NoteSearchResultDto[]>('search_notes', { query: oldWord }),
      ).toEqual([]);
      expect(
        await ipcBridge.invoke<NoteSearchResultDto[]>('search_notes', { query: oldTag }),
      ).toEqual([]);
      expect(
        (await ipcBridge.invoke<NoteSearchResultDto[]>('search_notes', { query: newWord })).map(
          (r) => r.page_id,
        ),
      ).toEqual([p.id]);
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  // --------------------------------------------------------------------------
  // F07 Boundaries & Negative Cases (5 tests)
  // --------------------------------------------------------------------------

  test('[T2-F07-01] Rapid page switching before 450ms autosave flushes edits to original page without bleed', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('flush');
    let nbId: string | null = null;

    try {
      const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
        title: `FlushNB-${uid}`,
      });
      nbId = nb.id;
      const sec = await ipcBridge.invoke<SectionDto>('create_section', {
        notebook_id: nb.id,
        title: 'Sec',
      });
      const pageA = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: sec.id,
        title: `PageA-${uid}`,
      });
      const pageB = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: sec.id,
        title: `PageB-${uid}`,
        plain_text: 'Initial B body',
        content_json: JSON.stringify({
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Initial B body' }] }],
        }),
      });

      await page.reload();
      await page.getByTestId('nav-notes').waitFor({ state: 'visible' });
      await page.getByTestId(`notebook-item-${nbId}`).locator('button').first().click();
      await page.getByTestId(`page-item-${pageA.id}`).locator('button').first().click();

      const prose = page.locator('.ProseMirror');
      await prose.click();
      await prose.type(`ExclusiveA-${uid}`);

      // Immediately switch to Page B before the 450ms timer fires
      await page.getByTestId(`page-item-${pageB.id}`).locator('button').first().click();
      await expect(page.getByTestId('page-title-input')).toHaveValue(`PageB-${uid}`);
      await expect(prose).toContainText('Initial B body');
      await expect(prose).not.toContainText(`ExclusiveA-${uid}`);

      await expect
        .poll(async () => (await ipcBridge.invoke<PageDetailDto>('get_page', { id: pageA.id })).plain_text)
        .toContain(`ExclusiveA-${uid}`);
      const detailB = await ipcBridge.invoke<PageDetailDto>('get_page', { id: pageB.id });
      expect(detailB.plain_text).not.toContain(`ExclusiveA-${uid}`);
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T2-F07-02] create_page with malformed content_json recovers gracefully in TipTap without crashing', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('mal');
    let nbId: string | null = null;

    try {
      const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
        title: `MalformedNB-${uid}`,
      });
      nbId = nb.id;
      const sec = await ipcBridge.invoke<SectionDto>('create_section', {
        notebook_id: nb.id,
        title: 'Sec',
      });
      const badPage = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: sec.id,
        title: `MalformedPage-${uid}`,
        content_json: '{not-valid-json',
        plain_text: 'fallback',
      });

      await page.reload();
      await page.getByTestId('nav-notes').waitFor({ state: 'visible' });
      await page.getByTestId(`notebook-item-${nbId}`).locator('button').first().click();
      await page.getByTestId(`page-item-${badPage.id}`).locator('button').first().click();

      const prose = page.locator('.ProseMirror');
      await expect(prose).toBeVisible();
      await prose.click();
      await prose.type(' Recovered typing');
      await expect(prose).toContainText('Recovered typing');
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T2-F07-03] Slash command menu shows empty state on /zzzznope and dismisses cleanly on Escape', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('slb');
    let nbId: string | null = null;

    try {
      await page.getByTestId('create-notebook-btn').click();
      await page.getByTestId('new-notebook-input').fill(`SlashBoundary-${uid}`);
      await page.getByTestId('new-notebook-submit').click();
      await expect(page.getByTestId('notebooks-list')).toContainText(`SlashBoundary-${uid}`);
      nbId = (await ipcBridge.invoke<NotebookDto[]>('list_notebooks')).find(
        (n) => n.title === `SlashBoundary-${uid}`,
      )!.id;

      const prose = page.locator('.ProseMirror');
      await prose.click();
      await prose.type('/zzzznope');

      const menu = page.getByTestId('slash-command-menu');
      await expect(menu).toBeVisible();
      await expect(menu).toContainText('No matching block or AI command');

      await page.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);
      await expect(prose.getByTestId('callout-node')).toHaveCount(0);
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T2-F07-04] Image picker disables Insert URL when blank and inserts <img> node with alt text when provided', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('img');
    let nbId: string | null = null;

    try {
      await page.getByTestId('create-notebook-btn').click();
      await page.getByTestId('new-notebook-input').fill(`ImgNB-${uid}`);
      await page.getByTestId('new-notebook-submit').click();
      await expect(page.getByTestId('notebooks-list')).toContainText(`ImgNB-${uid}`);
      nbId = (await ipcBridge.invoke<NotebookDto[]>('list_notebooks')).find(
        (n) => n.title === `ImgNB-${uid}`,
      )!.id;

      await page.getByTestId('toolbar-image').click();
      await expect(page.getByTestId('image-picker-popover')).toBeVisible();

      const insertBtn = page.getByTestId('image-insert-url-btn');
      await expect(insertBtn).toBeDisabled();

      await page.getByTestId('image-url-input').fill('   ');
      await expect(insertBtn).toBeDisabled();

      const dataUrl =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+X8sAAAAASUVORK5CYII=';
      await page.getByTestId('image-url-input').fill(dataUrl);
      await page.getByTestId('image-alt-input').fill(`Pixel-${uid}`);
      await expect(insertBtn).toBeEnabled();
      await insertBtn.click();

      await expect(page.getByTestId('image-picker-popover')).toHaveCount(0);
      const img = page.locator('.ProseMirror img');
      await expect(img).toBeVisible();
      await expect(img).toHaveAttribute('alt', `Pixel-${uid}`);
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T2-F07-05] run_inline_ai_action rejects empty text and invalid action with VALIDATION_ERROR', async ({
    lumina,
    page,
  }) => {
    await lumina.goto();

    const emptyErr = await invokeExpectError(page, 'run_inline_ai_action', {
      action: 'summarize',
      text: '   ',
    });
    expect(emptyErr.rejected).toBe(true);
    expect(emptyErr.code).toBe('VALIDATION_ERROR');

    const actionErr = await invokeExpectError(page, 'run_inline_ai_action', {
      action: 'bogus_action',
      text: 'Valid paragraph text',
    });
    expect(actionErr.rejected).toBe(true);
    expect(actionErr.code).toBe('VALIDATION_ERROR');
  });

  // --------------------------------------------------------------------------
  // F08 Boundaries & Negative Cases (5 tests)
  // --------------------------------------------------------------------------

  test('[T2-F08-01] [Edge #3] GFM Markdown export handles nested tasks, callout variants, inner triple backticks, and pipes in tables', async ({
    lumina,
    ipcBridge,
  }) => {
    await lumina.goto();
    const uid = uniqueId('gfm');
    let nbId: string | null = null;

    try {
      const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
        title: `EdgeGfmNB-${uid}`,
      });
      nbId = nb.id;
      const sec = await ipcBridge.invoke<SectionDto>('create_section', {
        notebook_id: nb.id,
        title: 'GFM',
      });

      const doc = {
        type: 'doc',
        content: [
          {
            type: 'taskList',
            content: [
              {
                type: 'taskItem',
                attrs: { checked: true },
                content: [
                  { type: 'paragraph', content: [{ type: 'text', text: 'Parent Done' }] },
                  {
                    type: 'taskList',
                    content: [
                      {
                        type: 'taskItem',
                        attrs: { checked: false },
                        content: [
                          {
                            type: 'paragraph',
                            content: [{ type: 'text', text: 'Nested Open' }],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
          {
            type: 'callout',
            attrs: { variant: 'warning' },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Warn text' }] }],
          },
          {
            type: 'callout',
            attrs: { variant: 'tip' },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Tip text' }] }],
          },
          {
            type: 'callout',
            attrs: { variant: 'danger' },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Danger text' }] }],
          },
          {
            type: 'codeBlock',
            attrs: { language: 'markdown' },
            content: [{ type: 'text', text: '```ts\nconst x = 1;\n```' }],
          },
          {
            type: 'table',
            content: [
              {
                type: 'tableRow',
                content: [
                  {
                    type: 'tableHeader',
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Expr' }] }],
                  },
                  {
                    type: 'tableHeader',
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Notes' }] }],
                  },
                ],
              },
              {
                type: 'tableRow',
                content: [
                  {
                    type: 'tableCell',
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a | b' }] }],
                  },
                  {
                    type: 'tableCell',
                    content: [{ type: 'paragraph', content: [] }],
                  },
                ],
              },
            ],
          },
        ],
      };

      const pg = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: sec.id,
        title: `EdgeGFM-${uid}`,
        content_json: JSON.stringify(doc),
        plain_text: 'Parent Done Nested Open Warn text Tip text Danger text',
      });

      const md = await ipcBridge.invoke<ExportResultDto>('export_notes', {
        scope: 'page',
        id: pg.id,
        format: 'markdown',
      });

      expect(md.content).toContain('- [x] Parent Done');
      expect(md.content).toContain('  - [ ] Nested Open');
      expect(md.content).toContain('> [!WARNING]');
      expect(md.content).toContain('> [!TIP]');
      expect(md.content).toContain('> [!CAUTION]');
      expect(md.content).toContain('````markdown');
      expect(md.content).toContain('| a \\| b |  |');
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T2-F08-02] Exporting an empty page and an empty section produces valid Markdown and JSON', async ({
    lumina,
    ipcBridge,
  }) => {
    await lumina.goto();
    const uid = uniqueId('emptyexp');
    let nbId: string | null = null;

    try {
      const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
        title: `EmptyExpNB-${uid}`,
      });
      nbId = nb.id;
      const emptySec = await ipcBridge.invoke<SectionDto>('create_section', {
        notebook_id: nb.id,
        title: `EmptySec-${uid}`,
      });

      const secMd = await ipcBridge.invoke<ExportResultDto>('export_notes', {
        scope: 'section',
        id: emptySec.id,
        format: 'markdown',
      });
      expect(secMd.content).toContain(`EmptySec-${uid}`);

      const secJson = await ipcBridge.invoke<ExportResultDto>('export_notes', {
        scope: 'section',
        id: emptySec.id,
        format: 'json',
      });
      expect(JSON.parse(secJson.content).scope).toBe('section');

      const emptyPage = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: emptySec.id,
        title: `EmptyPage-${uid}`,
      });
      const pgMd = await ipcBridge.invoke<ExportResultDto>('export_notes', {
        scope: 'page',
        id: emptyPage.id,
        format: 'markdown',
      });
      expect(pgMd.content).toContain(`# EmptyPage-${uid}`);

      const pgJson = await ipcBridge.invoke<ExportResultDto>('export_notes', {
        scope: 'page',
        id: emptyPage.id,
        format: 'json',
      });
      expect(JSON.parse(pgJson.content).scope).toBe('page');
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T2-F08-03] export_notes rejects invalid scope, invalid format, and missing target ID', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const nbs = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
    const existingNbId = nbs[0]?.id ?? 'nb-missing';

    const badScope = await invokeExpectError(page, 'export_notes', {
      scope: 'workspace',
      id: existingNbId,
      format: 'markdown',
    });
    expect(badScope.rejected).toBe(true);
    expect(badScope.code).toBe('VALIDATION_ERROR');

    const badFormat = await invokeExpectError(page, 'export_notes', {
      scope: 'notebook',
      id: existingNbId,
      format: 'pdf',
    });
    expect(badFormat.rejected).toBe(true);
    expect(badFormat.code).toBe('VALIDATION_ERROR');

    const missingTarget = await invokeExpectError(page, 'export_notes', {
      scope: 'page',
      id: 'missing-export-page-id',
      format: 'json',
    });
    expect(missingTarget.rejected).toBe(true);
    expect(missingTarget.code).toBe('NOT_FOUND');
  });

  test('[T2-F08-04] export_notes rejects unwritable dest_path containing null byte with IO_ERROR', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    const uid = uniqueId('badpath');
    let nbId: string | null = null;

    try {
      const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
        title: `BadPathNB-${uid}`,
      });
      nbId = nb.id;
      const sec = await ipcBridge.invoke<SectionDto>('create_section', {
        notebook_id: nb.id,
        title: 'Sec',
      });
      const pg = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: sec.id,
        title: `BadPathPage-${uid}`,
      });

      const ioErr = await invokeExpectError(page, 'export_notes', {
        scope: 'page',
        id: pg.id,
        format: 'markdown',
        dest_path: 'bad\0export.md',
      });
      expect(ioErr.rejected).toBe(true);
      expect(ioErr.code).toBe('IO_ERROR');
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });

  test('[T2-F08-05] Unicode, emoji, and XML/HTML characters round-trip intact in Markdown and JSON export', async ({
    lumina,
    ipcBridge,
  }) => {
    await lumina.goto();
    const uid = uniqueId('uni');
    const specialTitle = `🚀 LuminaFlow — café <>&" ${uid}`;
    const specialBody = `Unicode body: naïve résumé Ω ≈ π & <tag attr="1">ok</tag> ✨`;
    let nbId: string | null = null;

    try {
      const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
        title: `UnicodeNB-${uid}`,
      });
      nbId = nb.id;
      const sec = await ipcBridge.invoke<SectionDto>('create_section', {
        notebook_id: nb.id,
        title: 'Unicode',
      });
      const pg = await ipcBridge.invoke<PageDetailDto>('create_page', {
        section_id: sec.id,
        title: specialTitle,
        content_json: JSON.stringify({
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: specialBody }] }],
        }),
        plain_text: specialBody,
      });

      const md = await ipcBridge.invoke<ExportResultDto>('export_notes', {
        scope: 'page',
        id: pg.id,
        format: 'markdown',
      });
      expect(md.content).toContain(specialTitle);
      expect(md.content).toContain(specialBody);

      const jsonRes = await ipcBridge.invoke<ExportResultDto>('export_notes', {
        scope: 'page',
        id: pg.id,
        format: 'json',
      });
      const parsed = JSON.parse(jsonRes.content) as {
        scope: string;
        page?: { title: string; plain_text: string };
      };
      expect(parsed.scope).toBe('page');
      expect(parsed.page?.title).toBe(specialTitle);
      expect(parsed.page?.plain_text).toBe(specialBody);
    } finally {
      if (nbId) {
        await ipcBridge.invoke('delete_notebook', { id: nbId }).catch(() => {});
      }
    }
  });
});
