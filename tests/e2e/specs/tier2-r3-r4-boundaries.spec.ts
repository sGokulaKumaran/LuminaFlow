import { expect, test } from '../harness/fixtures.ts';
import type { Page } from '@playwright/test';
import type {
  CompleteTaskResultDto,
  GoalAnalyticsDto,
  StrategicGoalWithAnalyticsDto,
  TaskDto,
} from '../harness/tauri-ipc-mock.ts';

async function invokeExpectError(
  page: Page,
  cmd: string,
  args: Record<string, unknown> = {},
): Promise<{ code: string; message: string }> {
  const res = await page.evaluate(
    async ({ command, payload }) => {
      const internals = (
        window as unknown as {
          __TAURI_INTERNALS__: {
            invoke: (c: string, a?: Record<string, unknown>) => Promise<unknown>;
          };
        }
      ).__TAURI_INTERNALS__;
      try {
        const value = await internals.invoke(command, payload);
        return { ok: true as const, value };
      } catch (err) {
        return {
          ok: false as const,
          error: err as { code?: string; message?: string },
        };
      }
    },
    { command: cmd, payload: args },
  );
  expect(res.ok, `Expected IPC command ${cmd} to fail, but it succeeded`).toBe(
    false,
  );
  const errObj = (res as { ok: false; error?: { code?: string; message?: string } })
    .error;
  return {
    code: String(errObj?.code ?? ''),
    message: String(errObj?.message ?? ''),
  };
}

test.describe('Tier 2 — R3 & R4 Boundary, Negative & Edge-Case Tests (F09–F14)', () => {
  test.beforeEach(async ({ lumina, ipcBridge }) => {
    await lumina.goto();
    await ipcBridge.reset({ clock: '2026-05-04T10:00:00Z' });
  });

  // ── F09 Boundaries ────────────────────────────────────────────────────────

  test('[T2-F09-01] Empty and whitespace-only task titles fail with VALIDATION_ERROR on create_task and update_task', async ({
    ipcBridge,
    page,
  }) => {
    const emptyErr = await invokeExpectError(page, 'create_task', {
      input: { title: '' },
    });
    expect(emptyErr.code).toBe('VALIDATION_ERROR');

    const wsErr = await invokeExpectError(page, 'create_task', {
      input: { title: '   \t\n  ' },
    });
    expect(wsErr.code).toBe('VALIDATION_ERROR');

    const valid = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Valid task' },
    });
    const updateErr = await invokeExpectError(page, 'update_task', {
      id: valid.id,
      input: { title: '   ' },
    });
    expect(updateErr.code).toBe('VALIDATION_ERROR');
  });

  test('[T2-F09-02] Invalid task status values reject with VALIDATION_ERROR on create_task and update_task', async ({
    ipcBridge,
    page,
  }) => {
    const createErr = await invokeExpectError(page, 'create_task', {
      input: { title: 'Bad status', status: 'blocked' },
    });
    expect(createErr.code).toBe('VALIDATION_ERROR');

    const task = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Good task' },
    });
    const updateErr = await invokeExpectError(page, 'update_task', {
      id: task.id,
      input: { status: 'archived' },
    });
    expect(updateErr.code).toBe('VALIDATION_ERROR');
  });

  test('[T2-F09-03] Today Smart View boundary at 23:59:59Z vs 00:00:00Z next day and completed task filtering', async ({
    ipcBridge,
  }) => {
    const endOfToday = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'End of day', due_at: '2026-05-04T23:59:59Z' },
    });
    const startOfTomorrow = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Start of tomorrow', due_at: '2026-05-05T00:00:00Z' },
    });
    const completedOverdue = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Completed overdue',
        due_at: '2026-05-03T12:00:00Z',
        status: 'done',
      },
    });
    const completedToday = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Completed today',
        due_at: '2026-05-04T12:00:00Z',
        status: 'done',
      },
    });

    const todayActive = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'today',
      include_completed: false,
    });
    expect(todayActive.map((t) => t.id)).toEqual([endOfToday.id]);
    expect(todayActive.some((t) => t.id === startOfTomorrow.id)).toBe(false);

    const todayWithDone = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'today',
      include_completed: true,
    });
    const withDoneIds = todayWithDone.map((t) => t.id);
    expect(withDoneIds).toContain(endOfToday.id);
    expect(withDoneIds).toContain(completedToday.id);
    expect(withDoneIds).not.toContain(completedOverdue.id);
  });

  test('[T2-F09-04] list_tasks limit caps results and whitespace project_name does not appear in Projects Smart View', async ({
    ipcBridge,
  }) => {
    await ipcBridge.invoke('create_task', {
      input: { title: 'Task 1', project_name: 'Alpha' },
    });
    await ipcBridge.invoke('create_task', {
      input: { title: 'Task 2', project_name: 'Alpha' },
    });
    const blankProject = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Blank project', project_name: '   ' },
    });

    const limited = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
      limit: 1,
    });
    expect(limited).toHaveLength(1);

    const projects = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'projects',
    });
    expect(projects).toHaveLength(2);
    expect(projects.some((t) => t.id === blankProject.id)).toBe(false);
  });

  test('[T2-F09-05] Missing task IDs reject with NOT_FOUND on update_task, complete_task, and delete_task', async ({
    page,
  }) => {
    const updateErr = await invokeExpectError(page, 'update_task', {
      id: 'task-does-not-exist',
      input: { title: 'Nope' },
    });
    expect(updateErr.code).toBe('NOT_FOUND');

    const completeErr = await invokeExpectError(page, 'complete_task', {
      id: 'task-does-not-exist',
      completed: true,
    });
    expect(completeErr.code).toBe('NOT_FOUND');

    const deleteErr = await invokeExpectError(page, 'delete_task', {
      id: 'task-does-not-exist',
    });
    expect(deleteErr.code).toBe('NOT_FOUND');
  });

  // ── F10 Boundaries ────────────────────────────────────────────────────────

  test('[T2-F10-01] Out-of-range task priority (0, 5) rejects with VALIDATION_ERROR while boundaries 1 and 4 succeed', async ({
    ipcBridge,
    page,
  }) => {
    const lowCreate = await invokeExpectError(page, 'create_task', {
      input: { title: 'P0 invalid', priority: 0 },
    });
    expect(lowCreate.code).toBe('VALIDATION_ERROR');

    const highCreate = await invokeExpectError(page, 'create_task', {
      input: { title: 'P5 invalid', priority: 5 },
    });
    expect(highCreate.code).toBe('VALIDATION_ERROR');

    const p1 = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Boundary P1', priority: 1 },
    });
    const p4 = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Boundary P4', priority: 4 },
    });
    expect(p1.priority).toBe(1);
    expect(p4.priority).toBe(4);

    const updateErr = await invokeExpectError(page, 'update_task', {
      id: p1.id,
      input: { priority: 5 },
    });
    expect(updateErr.code).toBe('VALIDATION_ERROR');
  });

  test('[T2-F10-02] Subtask creation rejects empty/whitespace titles with VALIDATION_ERROR and missing task_id with NOT_FOUND', async ({
    ipcBridge,
    page,
  }) => {
    const task = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Parent task' },
    });

    const emptySub = await invokeExpectError(page, 'create_subtask', {
      task_id: task.id,
      title: '   ',
    });
    expect(emptySub.code).toBe('VALIDATION_ERROR');

    const missingParent = await invokeExpectError(page, 'create_subtask', {
      task_id: 'task-missing',
      title: 'Orphan step',
    });
    expect(missingParent.code).toBe('NOT_FOUND');
  });

  test('[T2-F10-03] toggle_subtask and delete_subtask on non-existent subtask ID return NOT_FOUND', async ({
    page,
  }) => {
    const toggleErr = await invokeExpectError(page, 'toggle_subtask', {
      id: 'sub-missing',
      is_completed: true,
    });
    expect(toggleErr.code).toBe('NOT_FOUND');

    const deleteErr = await invokeExpectError(page, 'delete_subtask', {
      id: 'sub-missing',
    });
    expect(deleteErr.code).toBe('NOT_FOUND');
  });

  test('[T2-F10-04] Task tag normalization deduplicates case-insensitively and ignores blank entries', async ({
    ipcBridge,
  }) => {
    const task = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Tag normalization check',
        tags: ['Work', ' work ', '', '   ', 'WORK', 'Deep'],
      },
    });

    expect(task.tags).toEqual(['Work', 'Deep']);
  });

  test('[T2-F10-05] Updating due_at or reminder_at resets due_soon_sent_at and reminder_sent_at so updated schedules fire', async ({
    ipcBridge,
  }) => {
    const task = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Rescheduled reminder task',
        reminder_at: '2026-05-04T11:00:00Z',
        due_at: '2026-05-04T11:10:00Z',
      },
    });

    await ipcBridge.setClock('2026-05-04T11:05:00Z');
    const firstTick = await ipcBridge.runSchedulerTick();
    expect(firstTick.filter((n) => n.task_id === task.id)).toHaveLength(2);

    const updated = await ipcBridge.invoke<TaskDto>('update_task', {
      id: task.id,
      input: {
        reminder_at: '2026-05-04T14:00:00Z',
        due_at: '2026-05-04T14:10:00Z',
      },
    });
    expect(updated.reminder_sent_at).toBeNull();
    expect(updated.due_soon_sent_at).toBeNull();

    await ipcBridge.setClock('2026-05-04T14:05:00Z');
    const secondTick = await ipcBridge.runSchedulerTick();
    const categories = secondTick
      .filter((n) => n.task_id === task.id)
      .map((n) => n.category)
      .sort();
    expect(categories).toEqual(['due_soon', 'reminder']);
  });

  // ── F11 Boundaries (Edge Case #4) ─────────────────────────────────────────

  test('[T2-F11-01] Double-completing a linked task via complete_task is strictly idempotent (+1 once) and uncompleting reverts to 0', async ({
    ipcBridge,
  }) => {
    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Idempotent Goal', cadence: 'weekly', target_count: 3 },
      },
    );
    const task = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Linked task', strategic_goal_id: goal.id },
    });

    const first = await ipcBridge.invoke<CompleteTaskResultDto>('complete_task', {
      id: task.id,
      completed: true,
    });
    expect(first.goal_progress!.pace.actual).toBe(1);

    const second = await ipcBridge.invoke<CompleteTaskResultDto>('complete_task', {
      id: task.id,
      completed: true,
    });
    expect(second.goal_progress!.pace.actual).toBe(1);

    const reverted = await ipcBridge.invoke<CompleteTaskResultDto>('complete_task', {
      id: task.id,
      completed: false,
    });
    expect(reverted.goal_progress!.pace.actual).toBe(0);
  });

  test('[T2-F11-02] Transitioning linked task status via update_task (done -> done -> in_progress) increments once and reverts cleanly', async ({
    ipcBridge,
  }) => {
    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Kanban Linked Goal', cadence: 'weekly', target_count: 3 },
      },
    );
    const task = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Kanban linked item', strategic_goal_id: goal.id },
    });

    await ipcBridge.invoke<TaskDto>('update_task', {
      id: task.id,
      input: { status: 'done' },
    });
    let analytics = await ipcBridge.invoke<GoalAnalyticsDto>('get_goal_analytics', {
      goal_id: goal.id,
    });
    expect(analytics.pace.actual).toBe(1);

    await ipcBridge.invoke<TaskDto>('update_task', {
      id: task.id,
      input: { status: 'done' },
    });
    analytics = await ipcBridge.invoke<GoalAnalyticsDto>('get_goal_analytics', {
      goal_id: goal.id,
    });
    expect(analytics.pace.actual).toBe(1);

    await ipcBridge.invoke<TaskDto>('update_task', {
      id: task.id,
      input: { status: 'in_progress' },
    });
    analytics = await ipcBridge.invoke<GoalAnalyticsDto>('get_goal_analytics', {
      goal_id: goal.id,
    });
    expect(analytics.pace.actual).toBe(0);
  });

  test('[T2-F11-03] Invalid goal title, cadence, target_count <= 0, and digest_per_week outside 0..7 reject with VALIDATION_ERROR', async ({
    ipcBridge,
    page,
  }) => {
    expect(
      (
        await invokeExpectError(page, 'create_strategic_goal', {
          input: { title: '  ', cadence: 'weekly', target_count: 3 },
        })
      ).code,
    ).toBe('VALIDATION_ERROR');

    expect(
      (
        await invokeExpectError(page, 'create_strategic_goal', {
          input: { title: 'Bad cadence', cadence: 'daily', target_count: 3 },
        })
      ).code,
    ).toBe('VALIDATION_ERROR');

    expect(
      (
        await invokeExpectError(page, 'create_strategic_goal', {
          input: { title: 'Zero target', cadence: 'weekly', target_count: 0 },
        })
      ).code,
    ).toBe('VALIDATION_ERROR');

    expect(
      (
        await invokeExpectError(page, 'create_strategic_goal', {
          input: { title: 'Negative target', cadence: 'weekly', target_count: -3 },
        })
      ).code,
    ).toBe('VALIDATION_ERROR');

    expect(
      (
        await invokeExpectError(page, 'create_strategic_goal', {
          input: {
            title: 'Digest too low',
            cadence: 'weekly',
            target_count: 3,
            digest_per_week: -1,
          },
        })
      ).code,
    ).toBe('VALIDATION_ERROR');

    expect(
      (
        await invokeExpectError(page, 'create_strategic_goal', {
          input: {
            title: 'Digest too high',
            cadence: 'weekly',
            target_count: 3,
            digest_per_week: 8,
          },
        })
      ).code,
    ).toBe('VALIDATION_ERROR');

    const valid = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Valid Goal', cadence: 'weekly', target_count: 3 },
      },
    );
    expect(
      (
        await invokeExpectError(page, 'update_strategic_goal', {
          id: valid.id,
          input: { target_count: 0 },
        })
      ).code,
    ).toBe('VALIDATION_ERROR');
  });

  test('[T2-F11-04] add_strategic_checkin rejects delta=0 with VALIDATION_ERROR and missing goal_id rejects with NOT_FOUND across commands', async ({
    ipcBridge,
    page,
  }) => {
    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Checkin Boundary Goal', cadence: 'weekly', target_count: 3 },
      },
    );
    const task = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Unlinked task' },
    });

    const zeroDelta = await invokeExpectError(page, 'add_strategic_checkin', {
      goal_id: goal.id,
      delta: 0,
    });
    expect(zeroDelta.code).toBe('VALIDATION_ERROR');

    const missingGoalCommands: Array<[string, Record<string, unknown>]> = [
      ['create_task', { input: { title: 'Orphan', strategic_goal_id: 'goal-missing' } }],
      [
        'update_task',
        { id: task.id, input: { strategic_goal_id: 'goal-missing' } },
      ],
      ['add_strategic_checkin', { goal_id: 'goal-missing', delta: 1 }],
      [
        'update_strategic_goal',
        { id: 'goal-missing', input: { title: 'Updated' } },
      ],
      ['delete_strategic_goal', { id: 'goal-missing' }],
    ];

    for (const [cmd, args] of missingGoalCommands) {
      const err = await invokeExpectError(page, cmd, args);
      expect(err.code).toBe('NOT_FOUND');
    }
  });

  test('[T2-F11-05] Negative manual check-in delta clamps period_series actual and heatmap count at 0', async ({
    ipcBridge,
  }) => {
    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Clamped Goal', cadence: 'weekly', target_count: 5 },
      },
    );

    await ipcBridge.invoke('add_strategic_checkin', {
      goal_id: goal.id,
      delta: 2,
    });
    const afterNegative = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'add_strategic_checkin',
      { goal_id: goal.id, delta: -5 },
    );

    const lastPoint =
      afterNegative.analytics.period_series[
        afterNegative.analytics.period_series.length - 1
      ];
    expect(lastPoint.actual).toBe(0);
    expect(lastPoint.completion_pct).toBe(0);
    expect(afterNegative.analytics.heatmap.every((c) => c.count >= 0)).toBe(true);
  });

  // ── F12 Boundaries (Edge Case #5) ─────────────────────────────────────────

  test('[T2-F12-01] Exact start of period (elapsed=0) guards against division by zero and reports expected=0 and On Track', async ({
    ipcBridge,
  }) => {
    await ipcBridge.setClock('2026-05-04T00:00:00Z');
    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Zero-elapsed guard', cadence: 'weekly', target_count: 3 },
      },
    );

    const analytics = await ipcBridge.invoke<GoalAnalyticsDto>('get_goal_analytics', {
      goal_id: goal.id,
    });
    expect(analytics.pace.expected).toBe(0);
    expect(analytics.pace.actual).toBe(0);
    expect(Number.isNaN(analytics.pace.expected)).toBe(false);
    expect(Number.isNaN(analytics.pace.delta)).toBe(false);
    expect(analytics.pace.status).toBe('On Track');
  });

  test('[T2-F12-02] Start-of-period check-in exceeding target (4/3) reports Ahead and completion_pct=133', async ({
    ipcBridge,
  }) => {
    await ipcBridge.setClock('2026-05-04T00:00:00Z');
    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Exceeding target', cadence: 'weekly', target_count: 3 },
      },
    );

    await ipcBridge.invoke('add_strategic_checkin', { goal_id: goal.id, delta: 4 });
    const analytics = await ipcBridge.invoke<GoalAnalyticsDto>('get_goal_analytics', {
      goal_id: goal.id,
    });

    expect(analytics.pace.expected).toBe(0);
    expect(analytics.pace.actual).toBe(4);
    expect(analytics.pace.status).toBe('Ahead');
    expect(
      analytics.period_series[analytics.period_series.length - 1].completion_pct,
    ).toBe(133);
  });

  test('[T2-F12-03] Zero check-ins across all periods returns all-zero actual, completion_pct, and heatmap level=0', async ({
    ipcBridge,
  }) => {
    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Empty Analytics Goal', cadence: 'weekly', target_count: 5 },
      },
    );

    const analytics = await ipcBridge.invoke<GoalAnalyticsDto>('get_goal_analytics', {
      goal_id: goal.id,
      periods: 4,
      heatmap_weeks: 4,
    });

    expect(analytics.period_series.every((p) => p.actual === 0)).toBe(true);
    expect(analytics.period_series.every((p) => p.completion_pct === 0)).toBe(true);
    expect(analytics.heatmap.every((c) => c.count === 0 && c.level === 0)).toBe(
      true,
    );
  });

  test('[T2-F12-04] Heatmap intensity tiers map counts 0, 1, 2, 3, 4 across levels 0..4 accurately', async ({
    ipcBridge,
  }) => {
    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Heatmap Tier Goal', cadence: 'weekly', target_count: 10 },
      },
    );

    await ipcBridge.setClock('2026-05-01T12:00:00Z');
    await ipcBridge.invoke('add_strategic_checkin', { goal_id: goal.id, delta: 1 });
    await ipcBridge.setClock('2026-05-02T12:00:00Z');
    await ipcBridge.invoke('add_strategic_checkin', { goal_id: goal.id, delta: 2 });
    await ipcBridge.setClock('2026-05-03T12:00:00Z');
    await ipcBridge.invoke('add_strategic_checkin', { goal_id: goal.id, delta: 3 });
    await ipcBridge.setClock('2026-05-04T12:00:00Z');
    await ipcBridge.invoke('add_strategic_checkin', { goal_id: goal.id, delta: 4 });

    const analytics = await ipcBridge.invoke<GoalAnalyticsDto>('get_goal_analytics', {
      goal_id: goal.id,
      periods: 2,
      heatmap_weeks: 2,
    });

    const byDate = new Map(analytics.heatmap.map((c) => [c.date, c]));
    expect(byDate.get('2026-04-30')!.level).toBe(0);
    expect(byDate.get('2026-05-01')!.level).toBe(2); // 1/4 = 0.25 -> 2
    expect(byDate.get('2026-05-02')!.level).toBe(3); // 2/4 = 0.50 -> 3
    expect(byDate.get('2026-05-03')!.level).toBe(4); // 3/4 = 0.75 -> 4
    expect(byDate.get('2026-05-04')!.level).toBe(4); // 4/4 = 1.00 -> 4
  });

  test('[T2-F12-05] get_goal_analytics rejects missing goal_id with NOT_FOUND and aligns monthly/quarterly/yearly boundaries across year ends', async ({
    ipcBridge,
    page,
  }) => {
    const missing = await invokeExpectError(page, 'get_goal_analytics', {
      goal_id: 'goal-missing',
    });
    expect(missing.code).toBe('NOT_FOUND');

    await ipcBridge.setClock('2026-02-15T12:00:00Z');
    const monthly = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Monthly', cadence: 'monthly', target_count: 5 },
      },
    );
    const mAnalytics = await ipcBridge.invoke<GoalAnalyticsDto>(
      'get_goal_analytics',
      { goal_id: monthly.id, periods: 3 },
    );
    expect(mAnalytics.period_series.map((p) => p.period_label)).toEqual([
      '2025-12',
      '2026-01',
      '2026-02',
    ]);

    await ipcBridge.setClock('2026-05-04T12:00:00Z');
    const quarterly = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Quarterly', cadence: 'quarterly', target_count: 10 },
      },
    );
    const qAnalytics = await ipcBridge.invoke<GoalAnalyticsDto>(
      'get_goal_analytics',
      { goal_id: quarterly.id, periods: 2 },
    );
    expect(qAnalytics.period_series.map((p) => p.period_label)).toEqual([
      '2026-Q1',
      '2026-Q2',
    ]);

    const yearly = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Yearly', cadence: 'yearly', target_count: 12 },
      },
    );
    const yAnalytics = await ipcBridge.invoke<GoalAnalyticsDto>(
      'get_goal_analytics',
      { goal_id: yearly.id, periods: 2 },
    );
    expect(yAnalytics.period_series.map((p) => p.period_label)).toEqual([
      '2025',
      '2026',
    ]);
  });

  // ── F13 Boundaries ────────────────────────────────────────────────────────

  test('[T2-F13-01] Submitting empty or whitespace-only title in quick-add-modal does not create a blank task', async ({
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

    await input.fill('   ');
    await submitBtn.click();

    const tasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
      include_completed: true,
    });
    expect(tasks).toHaveLength(0);
  });

  test('[T2-F13-02] Consecutive tray://quick-add-task events keep modal functional and do not create duplicate tasks', async ({
    ipcBridge,
    page,
  }) => {
    await ipcBridge.emitTrayQuickAdd();
    await ipcBridge.emitTrayQuickAdd();

    const modal = page.getByTestId('quick-add-modal');
    await expect(modal).toBeVisible();

    const input = page
      .getByTestId('quick-add-input')
      .or(modal.locator('input[type="text"], input:not([type])').first());
    const submitBtn = page
      .getByTestId('quick-add-submit')
      .or(modal.locator('button[type="submit"], button.btn-primary').first());

    await input.fill('Single Submit Task');
    await submitBtn.click();
    await expect(modal).toBeHidden();

    const tasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
      include_completed: true,
    });
    expect(tasks.filter((t) => t.title === 'Single Submit Task')).toHaveLength(1);
  });

  test('[T2-F13-03] Explicit trigger_test_notification stays unsuppressed during Quiet Hours and clearNotificationLog clears entries', async ({
    ipcBridge,
  }) => {
    await ipcBridge.setClock('2026-05-04T23:30:00Z');
    await ipcBridge.invoke('trigger_test_notification', {
      title: 'Manual test',
      body: 'Bypass quiet hours for manual test',
    });

    const log = await ipcBridge.getNotificationLog();
    expect(log).toHaveLength(1);
    expect(log[0].suppressed).toBe(false);

    await ipcBridge.clearNotificationLog();
    expect(await ipcBridge.getNotificationLog()).toEqual([]);
  });

  test('[T2-F13-04] plugin:event|unlisten stops event delivery after listener unregistration', async ({
    page,
  }) => {
    const receivedCount = await page.evaluate(async () => {
      const internals = (
        window as unknown as {
          __TAURI_INTERNALS__: {
            invoke: (c: string, a?: Record<string, unknown>) => Promise<unknown>;
            transformCallback: (cb: (data: unknown) => void) => number;
          };
          __LUMINA_TEST_BRIDGE__: {
            emitEvent: (name: string, payload?: unknown) => Promise<void>;
          };
        }
      ).__TAURI_INTERNALS__;
      const bridge = (
        window as unknown as {
          __LUMINA_TEST_BRIDGE__: {
            emitEvent: (name: string, payload?: unknown) => Promise<void>;
          };
        }
      ).__LUMINA_TEST_BRIDGE__;

      let count = 0;
      const cbId = internals.transformCallback(() => {
        count += 1;
      });
      const eventId = (await internals.invoke('plugin:event|listen', {
        event: 'test://ping',
        target: { kind: 'Any' },
        handler: cbId,
      })) as number;

      await bridge.emitEvent('test://ping', { seq: 1 });
      await internals.invoke('plugin:event|unlisten', {
        event: 'test://ping',
        eventId,
      });
      await bridge.emitEvent('test://ping', { seq: 2 });
      return count;
    });

    expect(receivedCount).toBe(1);
  });

  test('[T2-F13-05] update_settings rejects invalid theme, HH:MM times, negative due_soon_minutes, and out-of-range llama_server_port', async ({
    page,
  }) => {
    const invalidPayloads: Array<Record<string, unknown>> = [
      { theme: 'sepia' },
      { quiet_hours_start: '25:00' },
      { quiet_hours_start: '9:00' },
      { quiet_hours_end: '12:60' },
      { due_soon_minutes: -1 },
      { llama_server_port: 0 },
      { llama_server_port: 70000 },
    ];

    for (const patch of invalidPayloads) {
      const err = await invokeExpectError(page, 'update_settings', { patch });
      expect(err.code).toBe('VALIDATION_ERROR');
    }
  });

  // ── F14 Boundaries (Edge Cases #6 & #7) ───────────────────────────────────

  test('[T2-F14-01] Quiet Hours wraparound (22:00-08:00) suppresses at 22:00, 23:30, 02:15 and allows at 08:00 and 09:00', async ({
    ipcBridge,
  }) => {
    await ipcBridge.invoke('update_settings', {
      patch: {
        quiet_hours_enabled: true,
        quiet_hours_start: '22:00',
        quiet_hours_end: '08:00',
      },
    });

    const cases: Array<{ time: string; expectedSuppressed: boolean }> = [
      { time: '2026-05-04T22:00:00Z', expectedSuppressed: true },
      { time: '2026-05-04T23:30:00Z', expectedSuppressed: true },
      { time: '2026-05-05T02:15:00Z', expectedSuppressed: true },
      { time: '2026-05-05T08:00:00Z', expectedSuppressed: false },
      { time: '2026-05-05T09:00:00Z', expectedSuppressed: false },
    ];

    for (let i = 0; i < cases.length; i += 1) {
      const c = cases[i];
      await ipcBridge.setClock(c.time);
      const t = await ipcBridge.invoke<TaskDto>('create_task', {
        input: { title: `Quiet test ${i}`, reminder_at: c.time },
      });
      const tick = await ipcBridge.runSchedulerTick();
      const entry = tick.find(
        (n) => n.task_id === t.id && n.category === 'reminder',
      );
      expect(entry, `Expected reminder at ${c.time}`).toBeDefined();
      expect(entry!.suppressed).toBe(c.expectedSuppressed);
    }
  });

  test('[T2-F14-02] Same-day Quiet Hours (13:00-15:00), equal start/end (00:00-00:00), and quiet_hours_enabled=false behave accurately', async ({
    ipcBridge,
  }) => {
    await ipcBridge.invoke('update_settings', {
      patch: {
        quiet_hours_enabled: true,
        quiet_hours_start: '13:00',
        quiet_hours_end: '15:00',
      },
    });

    await ipcBridge.setClock('2026-05-04T13:30:00Z');
    const t1 = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Same-day quiet', reminder_at: '2026-05-04T13:30:00Z' },
    });
    const tick1 = await ipcBridge.runSchedulerTick();
    expect(tick1.find((n) => n.task_id === t1.id)!.suppressed).toBe(true);

    await ipcBridge.setClock('2026-05-04T15:00:00Z');
    const t2 = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Same-day end', reminder_at: '2026-05-04T15:00:00Z' },
    });
    const tick2 = await ipcBridge.runSchedulerTick();
    expect(tick2.find((n) => n.task_id === t2.id)!.suppressed).toBe(false);

    // Equal start/end -> never suppressed
    await ipcBridge.invoke('update_settings', {
      patch: { quiet_hours_start: '00:00', quiet_hours_end: '00:00' },
    });
    await ipcBridge.setClock('2026-05-04T16:00:00Z');
    const t3 = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Equal quiet window', reminder_at: '2026-05-04T16:00:00Z' },
    });
    const tick3 = await ipcBridge.runSchedulerTick();
    expect(tick3.find((n) => n.task_id === t3.id)!.suppressed).toBe(false);

    // Disabled -> never suppressed even during 22:00-08:00
    await ipcBridge.invoke('update_settings', {
      patch: {
        quiet_hours_enabled: false,
        quiet_hours_start: '22:00',
        quiet_hours_end: '08:00',
      },
    });
    await ipcBridge.setClock('2026-05-04T23:00:00Z');
    const t4 = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Disabled quiet', reminder_at: '2026-05-04T23:00:00Z' },
    });
    const tick4 = await ipcBridge.runSchedulerTick();
    expect(tick4.find((n) => n.task_id === t4.id)!.suppressed).toBe(false);
  });

  test('[T2-F14-03] Scheduler idempotency: 3 consecutive ticks after reminder_at emit exactly once on tick 1 and [] on ticks 2-3', async ({
    ipcBridge,
  }) => {
    const task = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Idempotent Reminder',
        reminder_at: '2026-05-04T10:30:00Z',
      },
    });

    await ipcBridge.setClock('2026-05-04T10:31:00Z');
    const tick1 = await ipcBridge.runSchedulerTick();
    const tick2 = await ipcBridge.runSchedulerTick();
    const tick3 = await ipcBridge.runSchedulerTick();

    expect(tick1.filter((n) => n.task_id === task.id)).toHaveLength(1);
    expect(tick2).toEqual([]);
    expect(tick3).toEqual([]);

    const tasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
    });
    expect(tasks.find((t) => t.id === task.id)!.reminder_sent_at).toBe(
      '2026-05-04T10:31:00Z',
    );
  });

  test('[T2-F14-04] Due-soon exact boundary: 1 second before window does not fire, exact window start fires once, inside window does not re-fire', async ({
    ipcBridge,
  }) => {
    const task = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Due soon boundary',
        due_at: '2026-05-04T10:15:00Z',
      },
    });

    await ipcBridge.setClock('2026-05-04T09:59:59Z');
    expect(await ipcBridge.runSchedulerTick()).toEqual([]);

    await ipcBridge.setClock('2026-05-04T10:00:00Z');
    const atBoundary = await ipcBridge.runSchedulerTick();
    expect(
      atBoundary.filter(
        (n) => n.task_id === task.id && n.category === 'due_soon',
      ),
    ).toHaveLength(1);

    await ipcBridge.setClock('2026-05-04T10:10:00Z');
    expect(await ipcBridge.runSchedulerTick()).toEqual([]);
  });

  test('[T2-F14-05] Strategic goals with digest_per_week=0 or is_archived=true never emit pace_digest notifications across weeks', async ({
    ipcBridge,
  }) => {
    await ipcBridge.invoke('create_strategic_goal', {
      input: {
        title: 'Silent Goal',
        cadence: 'weekly',
        target_count: 3,
        digest_per_week: 0,
      },
    });
    const archived = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: {
          title: 'Archived Goal',
          cadence: 'weekly',
          target_count: 3,
          digest_per_week: 3,
        },
      },
    );
    await ipcBridge.invoke('update_strategic_goal', {
      id: archived.id,
      input: { is_archived: true },
    });

    const tick1 = await ipcBridge.runSchedulerTick();
    expect(tick1).toEqual([]);

    await ipcBridge.setClock('2026-05-18T10:00:00Z');
    const tick2 = await ipcBridge.runSchedulerTick();
    expect(tick2).toEqual([]);
  });
});
