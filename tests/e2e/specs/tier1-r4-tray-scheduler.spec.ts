import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '../harness/fixtures.ts';
import type {
  AppSettingsDto,
  StrategicGoalWithAnalyticsDto,
  TaskDto,
} from '../harness/tauri-ipc-mock.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');

test.describe('Tier 1 — R4 System Tray, Notifications & Background Scheduler (F13–F14)', () => {
  test.beforeEach(async ({ lumina, ipcBridge }) => {
    await lumina.goto();
    await ipcBridge.reset({ clock: '2026-05-04T12:00:00Z' });
  });

  // ── F13: Windows System Tray, Quick Add & Native Toast Notifications ──────

  test('[T1-F13-01] Tray quick-add event opens the Quick Add Task modal in the running UI', async ({
    ipcBridge,
    page,
  }) => {
    const modal = page.getByTestId('quick-add-modal');
    await expect(modal).toBeHidden();

    await ipcBridge.emitTrayQuickAdd();
    await expect(modal).toBeVisible();
  });

  test('[T1-F13-02] Submitting a task inside quick-add-modal creates the task via IPC and closes the modal', async ({
    ipcBridge,
    page,
  }) => {
    await ipcBridge.emitTrayQuickAdd();

    const modal = page.getByTestId('quick-add-modal');
    await expect(modal).toBeVisible();

    const input = page
      .getByTestId('quick-add-input')
      .or(modal.locator('input[type="text"], input:not([type])').first());
    const submitBtn = page
      .getByTestId('quick-add-submit')
      .or(modal.locator('button[type="submit"], button.btn-primary').first());

    await input.fill('Tray Quick Captured Task');
    await submitBtn.click();

    await expect(modal).toBeHidden();

    const tasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
      include_completed: true,
    });
    expect(tasks.some((t) => t.title === 'Tray Quick Captured Task')).toBe(true);
  });

  test('[T1-F13-03] Pressing Escape while quick-add-modal is open closes the modal without creating a task', async ({
    ipcBridge,
    page,
  }) => {
    await ipcBridge.emitTrayQuickAdd();
    const modal = page.getByTestId('quick-add-modal');
    await expect(modal).toBeVisible();

    const input = page
      .getByTestId('quick-add-input')
      .or(modal.locator('input[type="text"], input:not([type])').first());
    await input.fill('Cancelled Quick Task');

    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();

    const tasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
      include_completed: true,
    });
    expect(tasks.some((t) => t.title === 'Cancelled Quick Task')).toBe(false);
  });

  test('[T1-F13-04] trigger_test_notification records an unsuppressed test entry in the notification log', async ({
    ipcBridge,
  }) => {
    await ipcBridge.clearNotificationLog();
    await ipcBridge.invoke('trigger_test_notification', {
      title: 'LuminaFlow Toast Check',
      body: 'Native notification channel operational',
    });

    const log = await ipcBridge.getNotificationLog();
    expect(log).toHaveLength(1);
    expect(log[0].title).toBe('LuminaFlow Toast Check');
    expect(log[0].body).toBe('Native notification channel operational');
    expect(log[0].category).toBe('test');
    expect(log[0].suppressed).toBe(false);
  });

  test('[T1-F13-05] Tauri packaging, tray-icon feature, notification capability, and NSIS installer hooks match contract', () => {
    const cargoToml = fs.readFileSync(
      path.join(REPO_ROOT, 'src-tauri', 'Cargo.toml'),
      'utf8',
    );
    expect(cargoToml).toMatch(/tauri\s*=\s*\{[^}]*tray-icon/);
    expect(cargoToml).toContain('tauri-plugin-notification');

    const capabilities = JSON.parse(
      fs.readFileSync(
        path.join(REPO_ROOT, 'src-tauri', 'capabilities', 'default.json'),
        'utf8',
      ),
    ) as { permissions: string[] };
    expect(capabilities.permissions).toContain('core:default');
    expect(capabilities.permissions).toContain('notification:default');
    expect(capabilities.permissions).toContain('shell:default');
    expect(capabilities.permissions).toContain('dialog:default');

    const tauriConf = JSON.parse(
      fs.readFileSync(
        path.join(REPO_ROOT, 'src-tauri', 'tauri.conf.json'),
        'utf8',
      ),
    ) as {
      identifier: string;
      bundle: {
        targets: string[];
        windows?: { nsis?: { installerHooks?: string } };
      };
    };
    expect(tauriConf.identifier).toBe('com.luminaflow.app');
    expect(tauriConf.bundle.targets).toContain('nsis');
    expect(tauriConf.bundle.windows?.nsis?.installerHooks).toBe(
      './windows/installer-hooks.nsh',
    );

    const nsisHooks = fs.readFileSync(
      path.join(REPO_ROOT, 'src-tauri', 'windows', 'installer-hooks.nsh'),
      'utf8',
    );
    expect(nsisHooks).toContain('NSIS_HOOK_PREINSTALL');
    expect(nsisHooks).toContain('NSIS_HOOK_PREUNINSTALL');
    expect(nsisHooks).toContain('llama-server.exe');
    expect(nsisHooks).toContain('taskkill');
  });

  // ── F14: Background Reminder, Pace Digest & Quiet Hours Scheduler ─────────

  test('[T1-F14-01] Exact reminder_at notification fires outside Quiet Hours when clock reaches reminder time', async ({
    ipcBridge,
  }) => {
    const task = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Call dentist',
        reminder_at: '2026-05-04T17:00:00Z',
      },
    });

    const beforeTick = await ipcBridge.runSchedulerTick();
    expect(beforeTick.some((n) => n.task_id === task.id)).toBe(false);

    await ipcBridge.setClock('2026-05-04T17:00:00Z');
    const dueTick = await ipcBridge.runSchedulerTick();
    const reminder = dueTick.find(
      (n) => n.task_id === task.id && n.category === 'reminder',
    );
    expect(reminder).toBeDefined();
    expect(reminder!.suppressed).toBe(false);
    expect(reminder!.title).toContain('Call dentist');
  });

  test('[T1-F14-02] Due-soon alert fires inside the configured due_soon_minutes window before due_at', async ({
    ipcBridge,
  }) => {
    const task = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Submit tax form',
        due_at: '2026-05-04T15:00:00Z',
      },
    });

    // 10 minutes before due_at with default due_soon_minutes = 15
    await ipcBridge.setClock('2026-05-04T14:50:00Z');
    const emitted = await ipcBridge.runSchedulerTick();
    const dueSoon = emitted.find(
      (n) => n.task_id === task.id && n.category === 'due_soon',
    );
    expect(dueSoon).toBeDefined();
    expect(dueSoon!.suppressed).toBe(false);
    expect(dueSoon!.title).toContain('Submit tax form');
  });

  test('[T1-F14-03] Strategic pace digest fires for active goal with digest_per_week=3 and waits 7/3 days before next digest', async ({
    ipcBridge,
  }) => {
    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: {
          title: 'LeetCode Streak',
          cadence: 'weekly',
          target_count: 3,
          unit: 'problems',
          digest_per_week: 3,
        },
      },
    );

    const tick1 = await ipcBridge.runSchedulerTick();
    const digest1 = tick1.find(
      (n) => n.goal_id === goal.id && n.category === 'pace_digest',
    );
    expect(digest1).toBeDefined();
    expect(digest1!.suppressed).toBe(false);

    // 2 days later (< 7/3 = 2.333 days) -> should NOT fire yet
    await ipcBridge.setClock('2026-05-06T12:00:00Z');
    const tick2 = await ipcBridge.runSchedulerTick();
    expect(
      tick2.some((n) => n.goal_id === goal.id && n.category === 'pace_digest'),
    ).toBe(false);

    // 3 days after initial digest (>= 7/3 days) -> fires again
    await ipcBridge.setClock('2026-05-07T12:00:00Z');
    const tick3 = await ipcBridge.runSchedulerTick();
    expect(
      tick3.some((n) => n.goal_id === goal.id && n.category === 'pace_digest'),
    ).toBe(true);
  });

  test('[T1-F14-04] Updating Quiet Hours and due_soon_minutes persists settings and alters scheduler behavior', async ({
    ipcBridge,
  }) => {
    const updated = await ipcBridge.invoke<AppSettingsDto>('update_settings', {
      patch: {
        due_soon_minutes: 30,
        quiet_hours_enabled: true,
        quiet_hours_start: '21:00',
        quiet_hours_end: '07:00',
      },
    });
    expect(updated.due_soon_minutes).toBe(30);
    expect(updated.quiet_hours_start).toBe('21:00');
    expect(updated.quiet_hours_end).toBe('07:00');

    const persisted = await ipcBridge.invoke<AppSettingsDto>('get_settings');
    expect(persisted.due_soon_minutes).toBe(30);
    expect(persisted.quiet_hours_start).toBe('21:00');

    const task = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Expanded window task',
        due_at: '2026-05-04T16:00:00Z',
      },
    });
    await ipcBridge.setClock('2026-05-04T15:35:00Z'); // 25m before due_at -> inside 30m window
    const emitted = await ipcBridge.runSchedulerTick();
    expect(
      emitted.some(
        (n) => n.task_id === task.id && n.category === 'due_soon' && !n.suppressed,
      ),
    ).toBe(true);
  });

  test('[T1-F14-05] Completed tasks do not emit reminder or due_soon notifications on scheduler ticks', async ({
    ipcBridge,
  }) => {
    const task = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Already finished task',
        due_at: '2026-05-04T15:00:00Z',
        reminder_at: '2026-05-04T14:30:00Z',
      },
    });
    await ipcBridge.invoke('complete_task', { id: task.id, completed: true });

    await ipcBridge.setClock('2026-05-04T14:55:00Z');
    const emitted = await ipcBridge.runSchedulerTick();
    expect(emitted.some((n) => n.task_id === task.id)).toBe(false);
  });
});
