import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '../harness/fixtures.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');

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

test.describe('Tier 1 — R1 App Shell, Theme, Kinetic Logo & Navigation (F01–F04)', () => {
  // --------------------------------------------------------------------------
  // F01 — App Packaging, Icons & SQLite Core (5 tests)
  // --------------------------------------------------------------------------

  test('[T1-F01-01] Tauri v2 config defines com.luminaflow.app, NSIS target, min window 960x640, and installer hooks', async () => {
    const confPath = path.join(REPO_ROOT, 'src-tauri', 'tauri.conf.json');
    const raw = fs.readFileSync(confPath, 'utf8');
    const conf = JSON.parse(raw) as {
      productName: string;
      identifier: string;
      app: { windows: Array<{ minWidth: number; minHeight: number }> };
      bundle: {
        targets: string[];
        windows?: { nsis?: { installerHooks?: string } };
      };
    };

    expect(conf.productName).toBe('LuminaFlow');
    expect(conf.identifier).toBe('com.luminaflow.app');
    expect(conf.bundle.targets).toContain('nsis');
    expect(conf.app.windows.length).toBeGreaterThan(0);
    expect(conf.app.windows[0].minWidth).toBe(960);
    expect(conf.app.windows[0].minHeight).toBe(640);

    const hooksRel = conf.bundle.windows?.nsis?.installerHooks;
    expect(hooksRel).toBeTruthy();
    const hooksPath = path.resolve(REPO_ROOT, 'src-tauri', hooksRel!);
    expect(fs.existsSync(hooksPath)).toBe(true);
    const hooksContent = fs.readFileSync(hooksPath, 'utf8');
    expect(hooksContent).toContain('NSIS_HOOK_PREINSTALL');
    expect(hooksContent).toContain('NSIS_HOOK_PREUNINSTALL');
  });

  test('[T1-F01-02] Tauri capabilities and Cargo.toml configure required desktop permissions and Rust crates', async () => {
    const capPath = path.join(REPO_ROOT, 'src-tauri', 'capabilities', 'default.json');
    const cap = JSON.parse(fs.readFileSync(capPath, 'utf8')) as {
      permissions: string[];
    };
    expect(cap.permissions).toEqual(
      expect.arrayContaining([
        'core:default',
        'notification:default',
        'shell:default',
        'dialog:default',
      ]),
    );

    const cargoPath = path.join(REPO_ROOT, 'src-tauri', 'Cargo.toml');
    const cargo = fs.readFileSync(cargoPath, 'utf8');
    expect(cargo).toContain('tauri =');
    expect(cargo).toContain('tray-icon');
    expect(cargo).toContain('tauri-plugin-notification');
    expect(cargo).toContain('rusqlite');
    expect(cargo).toContain('bundled');
    expect(cargo).toContain('keyring');
    expect(cargo).toContain('reqwest');
    expect(cargo).toContain('zip');
  });

  test('[T1-F01-03] Windows icons directory contains valid non-empty icon.ico, PNG dimensions, and Store logos', async () => {
    const iconsDir = path.join(REPO_ROOT, 'src-tauri', 'icons');
    const requiredFiles = [
      'icon.ico',
      '32x32.png',
      '128x128.png',
      '128x128@2x.png',
      'icon.icns',
      'StoreLogo.png',
    ];

    for (const file of requiredFiles) {
      const fullPath = path.join(iconsDir, file);
      expect(fs.existsSync(fullPath), `Missing icon ${file}`).toBe(true);
      expect(fs.statSync(fullPath).size).toBeGreaterThan(0);
    }

    const icoBuf = fs.readFileSync(path.join(iconsDir, 'icon.ico'));
    expect(icoBuf.subarray(0, 4)).toEqual(Buffer.from([0x00, 0x00, 0x01, 0x00]));

    const expectedPngDims: Array<[string, number, number]> = [
      ['32x32.png', 32, 32],
      ['128x128.png', 128, 128],
      ['128x128@2x.png', 256, 256],
    ];
    for (const [name, expectedW, expectedH] of expectedPngDims) {
      const pngBuf = fs.readFileSync(path.join(iconsDir, name));
      expect(pngBuf.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
      const width = pngBuf.readUInt32BE(16);
      const height = pngBuf.readUInt32BE(20);
      expect(width).toBe(expectedW);
      expect(height).toBe(expectedH);
    }
  });

  test('[T1-F01-04] SQLite schema and Rust lib.rs define WAL/FK, FTS5 pages_fts triggers, core tables, and settings/notes IPC', async () => {
    const schemaPath = path.join(REPO_ROOT, 'src-tauri', 'src', 'db', 'schema.sql');
    const schema = fs.readFileSync(schemaPath, 'utf8');
    const requiredSchemaTokens = [
      'CREATE TABLE IF NOT EXISTS notebooks',
      'CREATE TABLE IF NOT EXISTS sections',
      'CREATE TABLE IF NOT EXISTS pages',
      'CREATE VIRTUAL TABLE IF NOT EXISTS pages_fts USING fts5',
      'pages_ai',
      'pages_au',
      'pages_ad',
      'CREATE TABLE IF NOT EXISTS tags',
      'CREATE TABLE IF NOT EXISTS page_tags',
      'CREATE TABLE IF NOT EXISTS tasks',
      'CREATE TABLE IF NOT EXISTS subtasks',
      'CREATE TABLE IF NOT EXISTS strategic_goals',
      'CREATE TABLE IF NOT EXISTS strategic_checkins',
      'CREATE TABLE IF NOT EXISTS chat_sessions',
      'CREATE TABLE IF NOT EXISTS chat_messages',
      'CREATE TABLE IF NOT EXISTS local_models',
      'CREATE TABLE IF NOT EXISTS app_settings',
    ];
    for (const token of requiredSchemaTokens) {
      expect(schema).toContain(token);
    }

    const dbMod = fs.readFileSync(path.join(REPO_ROOT, 'src-tauri', 'src', 'db', 'mod.rs'), 'utf8');
    expect(dbMod).toContain('journal_mode = WAL');
    expect(dbMod).toContain('foreign_keys = ON');

    const libRs = fs.readFileSync(path.join(REPO_ROOT, 'src-tauri', 'src', 'lib.rs'), 'utf8');
    for (const cmd of [
      'db::get_settings',
      'db::update_settings',
      'notes::list_notebooks',
      'notes::create_page',
      'notes::search_notes',
      'notes::export::export_notes',
    ]) {
      expect(libRs).toContain(cmd);
    }
  });

  test('[T1-F01-05] App launches cleanly and get_settings IPC returns valid default AppSettingsDto fields', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await expect(page.getByTestId('workspace-notes')).toBeVisible();

    const settings = await ipcBridge.invoke<AppSettingsDto>('get_settings');
    expect(['dark', 'light']).toContain(settings.theme);
    expect(typeof settings.enable_local_models).toBe('boolean');
    expect(typeof settings.enable_only_local_models).toBe('boolean');
    expect(typeof settings.due_soon_minutes).toBe('number');
    expect(settings.due_soon_minutes).toBeGreaterThanOrEqual(0);
    expect(typeof settings.quiet_hours_enabled).toBe('boolean');
    expect(settings.quiet_hours_start).toMatch(/^\d{2}:\d{2}$/);
    expect(settings.quiet_hours_end).toMatch(/^\d{2}:\d{2}$/);
    expect(settings.llama_server_port).toBeGreaterThanOrEqual(1024);
  });

  // --------------------------------------------------------------------------
  // F02 — Theme System & Electric Prism Tokens (5 tests)
  // --------------------------------------------------------------------------

  test('[T1-F02-01] Default dark theme renders matte dark charcoal canvas (#141413) and surface (#1B1B1A)', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.invoke('update_settings', { patch: { theme: 'dark' } });
    await page.reload();
    await page.getByTestId('nav-notes').waitFor({ state: 'visible' });

    const colors = await page.evaluate(() => {
      const bodyBg = getComputedStyle(document.body).backgroundColor;
      const rail = document.querySelector('aside[aria-label="Primary Navigation"]');
      const surfaceBg = rail ? getComputedStyle(rail).backgroundColor : '';
      return { bodyBg, surfaceBg };
    });

    expect(colors.bodyBg).toBe('rgb(20, 20, 19)');
    expect(colors.surfaceBg).toBe('rgb(27, 27, 26)');
  });

  test('[T1-F02-02] Theme toggle switches to crisp alabaster light mode (#F8FAFC) and updates persisted settings', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.invoke('update_settings', { patch: { theme: 'dark' } });
    await page.reload();
    await page.getByTestId('nav-notes').waitFor({ state: 'visible' });

    try {
      await lumina.toggleTheme();
      await expect
        .poll(() =>
          page.evaluate(() => getComputedStyle(document.body).backgroundColor),
        )
        .toBe('rgb(248, 250, 252)');

      const updated = await ipcBridge.invoke<AppSettingsDto>('get_settings');
      expect(updated.theme).toBe('light');
    } finally {
      await ipcBridge.invoke('update_settings', { patch: { theme: 'dark' } });
    }
  });

  test('[T1-F02-03] Theme preference persists across page reload', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    try {
      const current = await ipcBridge.invoke<AppSettingsDto>('get_settings');
      if (current.theme !== 'dark') {
        await ipcBridge.invoke('update_settings', { patch: { theme: 'dark' } });
        await page.reload();
        await page.getByTestId('nav-notes').waitFor({ state: 'visible' });
      }

      await lumina.toggleTheme();
      await expect
        .poll(async () => (await ipcBridge.invoke<AppSettingsDto>('get_settings')).theme)
        .toBe('light');

      await page.reload();
      await page.getByTestId('nav-notes').waitFor({ state: 'visible' });

      const afterReloadBg = await page.evaluate(
        () => getComputedStyle(document.body).backgroundColor,
      );
      expect(afterReloadBg).toBe('rgb(248, 250, 252)');
      const afterReloadSettings = await ipcBridge.invoke<AppSettingsDto>('get_settings');
      expect(afterReloadSettings.theme).toBe('light');
    } finally {
      await ipcBridge.invoke('update_settings', { patch: { theme: 'dark' } });
    }
  });

  test('[T1-F02-04] Electric Prism CSS tokens (--prism-indigo, --prism-cyan, --prism-starlight) are active in DOM', async ({
    lumina,
    page,
  }) => {
    await lumina.goto();
    const tokens = await page.evaluate(() => {
      const style = getComputedStyle(document.documentElement);
      return {
        indigo: style.getPropertyValue('--prism-indigo').trim().toLowerCase(),
        cyan: style.getPropertyValue('--prism-cyan').trim().toLowerCase(),
        starlight: style.getPropertyValue('--prism-starlight').trim().toLowerCase(),
      };
    });

    expect(tokens.indigo).toBe('#4f46e5');
    expect(tokens.cyan).toBe('#22d3ee');
    expect(tokens.starlight).toBe('#e0f2fe');
  });

  test('[T1-F02-05] Toggling from light back to dark restores #141413 canvas and #F8FAFC primary ink', async ({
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
      await expect
        .poll(() =>
          page.evaluate(() => getComputedStyle(document.body).backgroundColor),
        )
        .toBe('rgb(248, 250, 252)');

      await lumina.toggleTheme();
      await expect
        .poll(() =>
          page.evaluate(() => ({
            bg: getComputedStyle(document.body).backgroundColor,
            fg: getComputedStyle(document.body).color,
          })),
        )
        .toEqual({
          bg: 'rgb(20, 20, 19)',
          fg: 'rgb(248, 250, 252)',
        });
    } finally {
      await ipcBridge.invoke('update_settings', { patch: { theme: 'dark' } });
    }
  });

  // --------------------------------------------------------------------------
  // F03 — LuminaLogo.tsx Kinetic Component (5 tests)
  // --------------------------------------------------------------------------

  test('[T1-F03-01] Left rail renders SVG LuminaLogo in idle state with orbital S-ribbon and star paths', async ({
    lumina,
    page,
  }) => {
    await lumina.goto();
    const logo = page.getByTestId('lumina-logo');
    await expect(logo).toBeVisible();

    const tagName = await logo.evaluate((el) => el.tagName.toLowerCase());
    expect(tagName).toBe('svg');
    expect(await logo.getAttribute('data-state')).toBe('idle');
    expect(await logo.locator('path').count()).toBeGreaterThanOrEqual(2);
    await expect(logo.getByTestId('lumina-logo-ribbons')).toBeVisible();
    await expect(logo.getByTestId('lumina-logo-spark')).toBeVisible();
  });

  test('[T1-F03-02] LuminaLogo embeds Electric Prism gradient stops (#4F46E5, #22D3EE, #E0F2FE)', async ({
    lumina,
    page,
  }) => {
    await lumina.goto();
    const stopColors = await page.getByTestId('lumina-logo').evaluate((svg) =>
      Array.from(svg.querySelectorAll('defs stop')).map((stop) =>
        (stop.getAttribute('stop-color') || '').toLowerCase(),
      ),
    );

    expect(stopColors).toContain('#4f46e5');
    expect(stopColors).toContain('#22d3ee');
    expect(stopColors).toContain('#e0f2fe');
  });

  test('[T1-F03-03] LuminaLogo renders in AI Chat workspace with idle state and positive square geometry', async ({
    lumina,
    page,
  }) => {
    await lumina.goto();
    await lumina.navigate('chat');
    await expect(page.getByTestId('workspace-chat')).toBeVisible();

    const chatLogo = page.getByTestId('chat-lumina-logo');
    await expect(chatLogo).toBeVisible();
    expect(await chatLogo.getAttribute('data-state')).toBe('idle');

    const box = await chatLogo.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(0);
    expect(box!.height).toBeGreaterThan(0);
    expect(Math.abs(box!.width - box!.height)).toBeLessThanOrEqual(1);
  });

  test('[T1-F03-04] LuminaLogo stays visible in idle state across all 4 workspace modes', async ({
    lumina,
    page,
  }) => {
    await lumina.goto();
    const modes: Array<'notes' | 'todo' | 'chat' | 'settings'> = [
      'notes',
      'todo',
      'chat',
      'settings',
    ];
    for (const mode of modes) {
      await lumina.navigate(mode);
      await expect(page.getByTestId(`workspace-${mode}`)).toBeVisible();
      const railLogo = page.getByTestId('lumina-logo');
      await expect(railLogo).toBeVisible();
      expect(await railLogo.getAttribute('data-state')).toBe('idle');
    }
  });

  test('[T1-F03-05] LuminaLogo retains accessible aria-label and stable non-clipped geometry across dark and light themes', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    try {
      const logo = page.getByTestId('lumina-logo');
      const label = await logo.getAttribute('aria-label');
      expect(label).toMatch(/lumina/i);
      const darkBox = await logo.boundingBox();
      expect(darkBox).not.toBeNull();
      expect(darkBox!.width).toBeGreaterThanOrEqual(30);

      await lumina.toggleTheme();
      await expect
        .poll(() =>
          page.evaluate(() => getComputedStyle(document.body).backgroundColor),
        )
        .toBe('rgb(248, 250, 252)');

      await expect(logo).toBeVisible();
      const lightBox = await logo.boundingBox();
      expect(lightBox).not.toBeNull();
      expect(Math.abs(lightBox!.width - darkBox!.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(lightBox!.height - darkBox!.height)).toBeLessThanOrEqual(1);
    } finally {
      await ipcBridge.invoke('update_settings', { patch: { theme: 'dark' } });
    }
  });

  // --------------------------------------------------------------------------
  // F04 — 3-Mode Left Rail, Ctrl+J & Ctrl+K Navigation (5 tests)
  // --------------------------------------------------------------------------

  test('[T1-F04-01] Left rail exposes Notes, To-Do, AI Chat, Settings, and Theme toggle with active aria-current', async ({
    lumina,
    page,
  }) => {
    await lumina.goto();
    for (const tid of ['nav-notes', 'nav-todo', 'nav-chat', 'nav-settings', 'theme-toggle']) {
      await expect(page.getByTestId(tid)).toBeVisible();
    }

    const navChecks: Array<{ mode: 'notes' | 'todo' | 'chat' | 'settings'; navId: string }> = [
      { mode: 'todo', navId: 'nav-todo' },
      { mode: 'chat', navId: 'nav-chat' },
      { mode: 'settings', navId: 'nav-settings' },
      { mode: 'notes', navId: 'nav-notes' },
    ];

    for (const { mode, navId } of navChecks) {
      await lumina.navigate(mode);
      await expect(page.getByTestId(`workspace-${mode}`)).toBeVisible();
      await expect(page.getByTestId(navId)).toHaveAttribute('aria-current', 'page');
    }
  });

  test('[T1-F04-02] Ctrl+J toggles ai-slide-over alongside Notes and To-Do without hiding the main workspace', async ({
    lumina,
    page,
  }) => {
    await lumina.goto();
    await expect(page.getByTestId('workspace-notes')).toBeVisible();

    await lumina.toggleAiSlideOver();
    await expect(page.getByTestId('ai-slide-over')).toBeVisible();
    await expect(page.getByTestId('workspace-notes')).toBeVisible();

    await lumina.navigate('todo');
    await expect(page.getByTestId('workspace-todo')).toBeVisible();
    await expect(page.getByTestId('ai-slide-over')).toBeVisible();

    await lumina.toggleAiSlideOver();
    await expect(page.getByTestId('ai-slide-over')).toBeHidden();
  });

  test('[T1-F04-03] Ctrl+K opens command-palette with autofocused input and Escape closes it', async ({
    lumina,
    page,
  }) => {
    await lumina.goto();
    await lumina.toggleCommandPalette();
    await expect(page.getByTestId('command-palette')).toBeVisible();
    await expect(page.getByTestId('command-palette-input')).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(page.getByTestId('command-palette')).toBeHidden();
  });

  test('[T1-F04-04] CommandPalette filters commands by query and executes mode switch via Enter', async ({
    lumina,
    page,
  }) => {
    await lumina.goto();
    await lumina.toggleCommandPalette();
    const input = page.getByTestId('command-palette-input');
    await expect(input).toBeVisible();

    await input.fill('To-Do');
    await expect(page.getByTestId('command-item-switch-todo')).toBeVisible();
    await expect(page.getByTestId('command-item-switch-notes')).toHaveCount(0);

    await input.press('Enter');
    await expect(page.getByTestId('command-palette')).toBeHidden();
    await expect(page.getByTestId('workspace-todo')).toBeVisible();
  });

  test('[T1-F04-05] CommandPalette Toggle AI Panel and Toggle Theme actions work cleanly', async ({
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
      await page.getByTestId('command-palette-input').fill('Toggle AI Panel');
      await page.getByTestId('command-item-toggle-ai-panel').click();
      await expect(page.getByTestId('command-palette')).toBeHidden();
      await expect(page.getByTestId('ai-slide-over')).toBeVisible();

      await page.keyboard.press('Control+KeyJ');
      await expect(page.getByTestId('ai-slide-over')).toBeHidden();

      await lumina.toggleCommandPalette();
      await page.getByTestId('command-palette-input').fill('Toggle Theme');
      await page.getByTestId('command-item-toggle-theme').click();
      await expect(page.getByTestId('command-palette')).toBeHidden();

      await expect
        .poll(() =>
          page.evaluate(() => getComputedStyle(document.body).backgroundColor),
        )
        .toBe('rgb(248, 250, 252)');
      const settings = await ipcBridge.invoke<AppSettingsDto>('get_settings');
      expect(settings.theme).toBe('light');
    } finally {
      await ipcBridge.invoke('update_settings', { patch: { theme: 'dark' } });
    }
  });
});
