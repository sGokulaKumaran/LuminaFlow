import { expect, test } from '../harness/fixtures.ts';

test.describe('E2E-M1 Harness Smoke Verification', () => {
  test.skip(
    process.env.LUMINAFLOW_MOCK !== '1',
    'Harness smoke specs run under opt-in LUMINAFLOW_MOCK=1 mode',
  );

  test('[SMOKE-HARNESS-01] Left rail navigation switches modes with zero console errors', async ({
    lumina,
    page,
  }) => {
    await lumina.goto();
    await expect(page.getByTestId('workspace-notes')).toBeVisible();

    await lumina.navigate('todo');
    await expect(page.getByTestId('workspace-todo')).toBeVisible();

    await lumina.navigate('chat');
    await expect(page.getByTestId('workspace-chat')).toBeVisible();

    await lumina.navigate('settings');
    await expect(page.getByTestId('workspace-settings')).toBeVisible();

    await lumina.navigate('notes');
    await expect(page.getByTestId('workspace-notes')).toBeVisible();
  });

  test('[SMOKE-HARNESS-02] Theme toggle persists across page reload via IPC mock', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await lumina.toggleTheme();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    const settingsBefore = await ipcBridge.invoke<{ theme: string }>('get_settings');
    expect(settingsBefore.theme).toBe('light');

    await page.reload();
    await page.getByTestId('nav-notes').waitFor({ state: 'visible' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  test('[SMOKE-HARNESS-03] Ctrl+K, Ctrl+J, Escape, and tray://quick-add-task modal work cleanly', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();

    await lumina.toggleCommandPalette();
    await expect(page.getByTestId('command-palette')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('command-palette')).toBeHidden();

    await lumina.toggleAiSlideOver();
    await expect(page.getByTestId('ai-slide-over')).toBeVisible();
    await page.keyboard.press('Control+KeyJ');
    await expect(page.getByTestId('ai-slide-over')).toBeHidden();

    await ipcBridge.emitTrayQuickAdd();
    await expect(page.getByTestId('quick-add-modal')).toBeVisible();
    await page.getByTestId('quick-add-input').fill('Smoke Quick Task');
    await page.getByTestId('quick-add-submit').click();
    await expect(page.getByTestId('quick-add-modal')).toBeHidden();

    const tasks = await ipcBridge.invoke<Array<{ title: string }>>('list_tasks', {
      smart_view: 'all',
      include_completed: true,
    });
    expect(tasks.some((t) => t.title === 'Smoke Quick Task')).toBe(true);
  });

  test('[SMOKE-HARNESS-04] AI Chat has zero manual model picker, streams via Channel, and integrates SseMockServer', async ({
    lumina,
    ipcBridge,
    sseMock,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'gemini',
      api_key: 'mock-gemini-key',
    });

    await lumina.navigate('chat');
    await expect(page.getByTestId('workspace-chat').locator('select')).toHaveCount(0);
    await expect(page.getByTestId('toggle-enable-local-models')).toBeVisible();
    await expect(page.getByTestId('toggle-enable-only-local-models')).toBeVisible();
    expect(await lumina.getLogoState()).toBe('idle');

    await ipcBridge.setNextAiResponse({
      chunks: ['Hello ', 'from ', 'Channel!'],
    });

    await page.getByTestId('chat-input').fill('Explain tactical vs strategic plans');
    await page.getByTestId('chat-send').click();

    await expect(page.getByTestId('chat-messages')).toContainText(
      'Hello from Channel!',
    );
    expect(await lumina.getLogoState()).toBe('idle');

    const healthRes = await fetch(`${sseMock.getUrl()}/health`);
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as { ok: boolean };
    expect(healthJson.ok).toBe(true);
  });
});
