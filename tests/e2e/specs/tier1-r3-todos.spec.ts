import { expect, test } from '../harness/fixtures.ts';
import type {
  CompleteTaskResultDto,
  GoalAnalyticsDto,
  StrategicGoalWithAnalyticsDto,
  SubtaskDto,
  TaskDto,
} from '../harness/tauri-ipc-mock.ts';

const ISO_UTC_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

test.describe('Tier 1 — R3 Tactical & Strategic To-Do System (F09–F12)', () => {
  test.beforeEach(async ({ lumina, ipcBridge }) => {
    await lumina.goto();
    await ipcBridge.reset({ clock: '2026-05-04T10:00:00Z' });
  });

  // ── F09: Tactical Smart Views & List/Kanban ───────────────────────────────

  test('[T1-F09-01] Navigate to To-Do workspace and create an Inbox task without due_at or project_name', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.navigate('todo');
    await expect(page.getByTestId('workspace-todo')).toBeVisible();

    const created = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Capture unscheduled idea',
        notes: 'Quick brain dump',
      },
    });

    expect(created.id).toBeTruthy();
    expect(created.title).toBe('Capture unscheduled idea');
    expect(created.status).toBe('todo');
    expect(created.priority).toBe(4);
    expect(created.is_inbox).toBe(true);
    expect(created.due_at).toBeNull();
    expect(created.project_name).toBeNull();
    expect(created.created_at).toMatch(ISO_UTC_REGEX);

    const inboxTasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'inbox',
    });
    expect(inboxTasks.some((t) => t.id === created.id)).toBe(true);
  });

  test('[T1-F09-02] Today Smart View includes overdue and due-today tasks while excluding future and inbox tasks', async ({
    ipcBridge,
  }) => {
    const overdue = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Overdue report',
        due_at: '2026-05-03T18:00:00Z',
      },
    });
    const dueToday = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Today standup prep',
        due_at: '2026-05-04T17:00:00Z',
      },
    });
    const futureTask = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Future milestone',
        due_at: '2026-05-06T09:00:00Z',
      },
    });
    const inboxTask = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Unscheduled inbox item',
      },
    });

    const todayTasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'today',
    });
    const todayIds = todayTasks.map((t) => t.id);

    expect(todayIds).toContain(overdue.id);
    expect(todayIds).toContain(dueToday.id);
    expect(todayIds).not.toContain(futureTask.id);
    expect(todayIds).not.toContain(inboxTask.id);
  });

  test('[T1-F09-03] Upcoming Smart View excludes today/inbox tasks and sorts future tasks chronologically by due_at', async ({
    ipcBridge,
  }) => {
    await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Inbox item' },
    });
    await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Due today', due_at: '2026-05-04T20:00:00Z' },
    });
    const may10 = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'May 10 task', due_at: '2026-05-10T09:00:00Z' },
    });
    const may06 = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'May 06 task', due_at: '2026-05-06T09:00:00Z' },
    });
    const may08 = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'May 08 task', due_at: '2026-05-08T14:30:00Z' },
    });

    const upcoming = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'upcoming',
    });

    expect(upcoming.map((t) => t.id)).toEqual([may06.id, may08.id, may10.id]);
    expect(upcoming.every((t) => t.due_at! > '2026-05-04T23:59:59Z')).toBe(true);
  });

  test('[T1-F09-04] Projects Smart View returns only tasks with project_name and filters accurately by project', async ({
    ipcBridge,
  }) => {
    const alpha = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Alpha task', project_name: 'Alpha' },
    });
    const beta = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Beta task', project_name: 'Beta' },
    });
    const noProject = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'No project task' },
    });

    const projectTasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'projects',
    });
    const projectIds = projectTasks.map((t) => t.id);
    expect(projectIds).toContain(alpha.id);
    expect(projectIds).toContain(beta.id);
    expect(projectIds).not.toContain(noProject.id);
    expect(alpha.is_inbox).toBe(false);

    const alphaOnly = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'projects',
      project_name: 'Alpha',
    });
    expect(alphaOnly.map((t) => t.id)).toEqual([alpha.id]);
  });

  test('[T1-F09-05] Kanban status transitions (todo -> in_progress -> done) maintain completed_at and completion filters', async ({
    ipcBridge,
  }) => {
    const task = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Kanban card' },
    });
    expect(task.status).toBe('todo');
    expect(task.completed_at).toBeNull();

    const inProgress = await ipcBridge.invoke<TaskDto>('update_task', {
      id: task.id,
      input: { status: 'in_progress' },
    });
    expect(inProgress.status).toBe('in_progress');
    expect(inProgress.completed_at).toBeNull();

    const done = await ipcBridge.invoke<TaskDto>('update_task', {
      id: task.id,
      input: { status: 'done' },
    });
    expect(done.status).toBe('done');
    expect(done.completed_at).toMatch(ISO_UTC_REGEX);

    const activeOnly = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
      include_completed: false,
    });
    expect(activeOnly.some((t) => t.id === task.id)).toBe(false);

    const doneFiltered = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
      status: 'done',
    });
    expect(doneFiltered.some((t) => t.id === task.id)).toBe(true);

    const withCompleted = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
      include_completed: true,
    });
    expect(withCompleted.some((t) => t.id === task.id)).toBe(true);
  });

  // ── F10: Expandable Task Rows, Priorities, Subtasks & Dates ───────────────

  test('[T1-F10-01] Create tasks with priorities P1-P4, notes, due_at, reminder_at, and tags', async ({
    ipcBridge,
  }) => {
    const p1 = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Critical security patch',
        notes: 'Verify Rust crate advisory',
        priority: 1,
        due_at: '2026-05-04T18:00:00Z',
        reminder_at: '2026-05-04T17:00:00Z',
        tags: ['work', 'urgent'],
      },
    });
    const p2 = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'High priority', priority: 2 },
    });
    const p3 = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Medium priority', priority: 3 },
    });
    const p4 = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Low priority', priority: 4 },
    });

    expect(p1.priority).toBe(1);
    expect(p1.notes).toBe('Verify Rust crate advisory');
    expect(p1.due_at).toBe('2026-05-04T18:00:00Z');
    expect(p1.reminder_at).toBe('2026-05-04T17:00:00Z');
    expect(p1.tags).toEqual(['work', 'urgent']);
    expect(p1.is_inbox).toBe(false);
    expect([p2.priority, p3.priority, p4.priority]).toEqual([2, 3, 4]);
  });

  test('[T1-F10-02] Update task fields and normalize duplicate/mixed-case tags', async ({
    ipcBridge,
  }) => {
    const created = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Original title', priority: 4, tags: ['initial'] },
    });

    await ipcBridge.setClock('2026-05-04T11:30:00Z');
    const updated = await ipcBridge.invoke<TaskDto>('update_task', {
      id: created.id,
      input: {
        title: 'Refined task title',
        notes: 'Updated details',
        priority: 2,
        due_at: '2026-05-05T15:00:00Z',
        reminder_at: '2026-05-05T14:00:00Z',
        tags: ['Backend', 'backend', 'Review'],
      },
    });

    expect(updated.title).toBe('Refined task title');
    expect(updated.notes).toBe('Updated details');
    expect(updated.priority).toBe(2);
    expect(updated.due_at).toBe('2026-05-05T15:00:00Z');
    expect(updated.reminder_at).toBe('2026-05-05T14:00:00Z');
    expect(updated.updated_at).toBe('2026-05-04T11:30:00Z');
    expect(updated.tags).toEqual(['Backend', 'Review']);
  });

  test('[T1-F10-03] Subtasks lifecycle: create ordered subtasks, toggle completion, and delete subtask', async ({
    ipcBridge,
  }) => {
    const task = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Ship release' },
    });

    const sub1 = await ipcBridge.invoke<SubtaskDto>('create_subtask', {
      task_id: task.id,
      title: 'Run cargo test',
    });
    const sub2 = await ipcBridge.invoke<SubtaskDto>('create_subtask', {
      task_id: task.id,
      title: 'Build NSIS installer',
    });

    expect(sub1.sort_order).toBe(0);
    expect(sub2.sort_order).toBe(1);
    expect(sub1.is_completed).toBe(false);

    const toggled = await ipcBridge.invoke<SubtaskDto>('toggle_subtask', {
      id: sub1.id,
      is_completed: true,
    });
    expect(toggled.is_completed).toBe(true);

    let list = await ipcBridge.invoke<TaskDto[]>('list_tasks', { smart_view: 'all' });
    let loaded = list.find((t) => t.id === task.id)!;
    expect(loaded.subtasks.map((s) => [s.title, s.is_completed])).toEqual([
      ['Run cargo test', true],
      ['Build NSIS installer', false],
    ]);

    await ipcBridge.invoke('delete_subtask', { id: sub2.id });
    list = await ipcBridge.invoke<TaskDto[]>('list_tasks', { smart_view: 'all' });
    loaded = list.find((t) => t.id === task.id)!;
    expect(loaded.subtasks.map((s) => s.id)).toEqual([sub1.id]);
  });

  test('[T1-F10-04] Deleting a task cascades subtasks and removes it from all task lists', async ({
    ipcBridge,
  }) => {
    const task = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Disposable task',
        tags: ['ephemeral'],
      },
    });
    await ipcBridge.invoke<SubtaskDto>('create_subtask', {
      task_id: task.id,
      title: 'Child step',
    });

    await ipcBridge.invoke('delete_task', { id: task.id });

    const allTasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
      include_completed: true,
    });
    expect(allTasks.some((t) => t.id === task.id)).toBe(false);

    const state = await ipcBridge.getState<{ subtasks?: SubtaskDto[] }>();
    expect((state.subtasks ?? []).some((s) => s.task_id === task.id)).toBe(false);
  });

  test('[T1-F10-05] Filter tasks by tag case-insensitively and update is_inbox when due_at/project_name change', async ({
    ipcBridge,
  }) => {
    const task = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Inbox to scheduled',
        tags: ['DeepWork'],
      },
    });
    expect(task.is_inbox).toBe(true);

    const byTag = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
      tag: 'deepwork',
    });
    expect(byTag.map((t) => t.id)).toEqual([task.id]);

    const withProject = await ipcBridge.invoke<TaskDto>('update_task', {
      id: task.id,
      input: { project_name: 'Core' },
    });
    expect(withProject.is_inbox).toBe(false);

    const backToInbox = await ipcBridge.invoke<TaskDto>('update_task', {
      id: task.id,
      input: { project_name: null, due_at: null },
    });
    expect(backToInbox.is_inbox).toBe(true);
  });

  // ── F11: Strategic Goals, Manual Check-Ins & Tactical +1 Auto-Link ────────

  test('[T1-F11-01] CRUD for strategic_goals across weekly, monthly, quarterly, and yearly cadences', async ({
    ipcBridge,
  }) => {
    const weekly = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: {
          title: 'LeetCode Practice',
          description: 'Solve medium/hard problems',
          cadence: 'weekly',
          target_count: 3,
          unit: 'problems',
          color: '#4F46E5',
          digest_per_week: 3,
        },
      },
    );
    const monthly = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Books Read', cadence: 'monthly', target_count: 2, unit: 'books' },
      },
    );
    const quarterly = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Ship Releases', cadence: 'quarterly', target_count: 4 },
      },
    );
    const yearly = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Conferences', cadence: 'yearly', target_count: 2 },
      },
    );

    const goals = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto[]>(
      'list_strategic_goals',
    );
    expect(goals.map((g) => g.cadence)).toEqual([
      'weekly',
      'monthly',
      'quarterly',
      'yearly',
    ]);

    const updated = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'update_strategic_goal',
      {
        id: weekly.id,
        input: { title: 'LeetCode Deep Practice', target_count: 5 },
      },
    );
    expect(updated.title).toBe('LeetCode Deep Practice');
    expect(updated.target_count).toBe(5);
    expect(monthly.id).toBeTruthy();
    expect(quarterly.id).toBeTruthy();
    expect(yearly.id).toBeTruthy();
  });

  test('[T1-F11-02] Manual check-ins accumulate in pace.actual and current period_series entry', async ({
    ipcBridge,
  }) => {
    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Workout Sessions', cadence: 'weekly', target_count: 4, unit: 'sessions' },
      },
    );

    const afterFirst = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'add_strategic_checkin',
      { goal_id: goal.id, delta: 1, note: 'Monday morning run' },
    );
    expect(afterFirst.analytics.pace.actual).toBe(1);

    const afterSecond = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'add_strategic_checkin',
      { goal_id: goal.id, delta: 2, note: 'Double strength session' },
    );
    expect(afterSecond.analytics.pace.actual).toBe(3);

    const series = afterSecond.analytics.period_series;
    expect(series[series.length - 1].actual).toBe(3);
    expect(series[series.length - 1].completion_pct).toBe(75);
  });

  test('[T1-F11-03] Completing a tactical task linked via strategic_goal_id automatically logs +1 progress', async ({
    ipcBridge,
  }) => {
    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Finish 3 LeetCode problems/week', cadence: 'weekly', target_count: 3 },
      },
    );
    const task = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Solve Binary Tree Maximum Path Sum',
        strategic_goal_id: goal.id,
      },
    });

    const result = await ipcBridge.invoke<CompleteTaskResultDto>('complete_task', {
      id: task.id,
      completed: true,
    });

    expect(result.task.status).toBe('done');
    expect(result.task.completed_at).toMatch(ISO_UTC_REGEX);
    expect(result.goal_progress).not.toBeNull();
    expect(result.goal_progress!.goal_id).toBe(goal.id);
    expect(result.goal_progress!.pace.actual).toBe(1);
  });

  test('[T1-F11-04] Uncompleting a linked tactical task reverts the task_auto +1 check-in cleanly', async ({
    ipcBridge,
  }) => {
    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Algorithm Drills', cadence: 'weekly', target_count: 3 },
      },
    );
    const task = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Solve Graph Shortest Path',
        strategic_goal_id: goal.id,
      },
    });

    const completedRes = await ipcBridge.invoke<CompleteTaskResultDto>('complete_task', {
      id: task.id,
      completed: true,
    });
    expect(completedRes.goal_progress!.pace.actual).toBe(1);

    const revertedRes = await ipcBridge.invoke<CompleteTaskResultDto>('complete_task', {
      id: task.id,
      completed: false,
    });
    expect(revertedRes.task.status).toBe('todo');
    expect(revertedRes.task.completed_at).toBeNull();
    expect(revertedRes.goal_progress!.pace.actual).toBe(0);
  });

  test('[T1-F11-05] Archiving hides goal by default and deleting goal unlinks tactical tasks without deleting them', async ({
    ipcBridge,
  }) => {
    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Temporary Goal', cadence: 'monthly', target_count: 5 },
      },
    );
    const linkedTask = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Linked task stays alive', strategic_goal_id: goal.id },
    });

    await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>('update_strategic_goal', {
      id: goal.id,
      input: { is_archived: true },
    });

    const activeGoals = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto[]>(
      'list_strategic_goals',
      { include_archived: false },
    );
    expect(activeGoals.some((g) => g.id === goal.id)).toBe(false);

    const allGoals = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto[]>(
      'list_strategic_goals',
      { include_archived: true },
    );
    expect(allGoals.some((g) => g.id === goal.id && g.is_archived)).toBe(true);

    await ipcBridge.invoke('delete_strategic_goal', { id: goal.id });

    const tasksAfterDelete = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
    });
    const surviving = tasksAfterDelete.find((t) => t.id === linkedTask.id);
    expect(surviving).toBeDefined();
    expect(surviving!.strategic_goal_id).toBeNull();
  });

  // ── F12: Strategic Visual Graph Suite ─────────────────────────────────────

  test('[T1-F12-01] get_goal_analytics returns period_series of requested length ordered chronologically', async ({
    ipcBridge,
  }) => {
    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Weekly Writing', cadence: 'weekly', target_count: 5 },
      },
    );

    const analytics = await ipcBridge.invoke<GoalAnalyticsDto>('get_goal_analytics', {
      goal_id: goal.id,
      periods: 6,
      heatmap_weeks: 4,
    });

    expect(analytics.goal_id).toBe(goal.id);
    expect(analytics.period_series).toHaveLength(6);
    for (let i = 0; i < analytics.period_series.length; i += 1) {
      const point = analytics.period_series[i];
      expect(point.period_label).toMatch(/^\d{4}-W\d{2}$/);
      expect(point.period_start).toMatch(ISO_UTC_REGEX);
      expect(point.period_end).toMatch(ISO_UTC_REGEX);
      expect(point.target).toBe(5);
      expect(point.actual).toBe(0);
      expect(point.completion_pct).toBe(0);
      if (i > 0) {
        expect(point.period_start > analytics.period_series[i - 1].period_start).toBe(true);
      }
    }
  });

  test('[T1-F12-02] Check-ins across multiple weeks bucket into separate period_series entries with accurate completion_pct', async ({
    ipcBridge,
  }) => {
    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Multi-week Habit', cadence: 'weekly', target_count: 4 },
      },
    );

    await ipcBridge.setClock('2026-05-05T10:00:00Z');
    await ipcBridge.invoke('add_strategic_checkin', { goal_id: goal.id, delta: 2 });

    await ipcBridge.setClock('2026-05-12T10:00:00Z');
    await ipcBridge.invoke('add_strategic_checkin', { goal_id: goal.id, delta: 3 });

    const analytics = await ipcBridge.invoke<GoalAnalyticsDto>('get_goal_analytics', {
      goal_id: goal.id,
      periods: 4,
      heatmap_weeks: 4,
    });

    const prevWeek = analytics.period_series[2];
    const currWeek = analytics.period_series[3];
    expect(prevWeek.period_start).toBe('2026-05-04T00:00:00Z');
    expect(currWeek.period_start).toBe('2026-05-11T00:00:00Z');
    expect(prevWeek.period_label).not.toBe(currWeek.period_label);
    expect(prevWeek.actual).toBe(2);
    expect(prevWeek.completion_pct).toBe(50);
    expect(currWeek.actual).toBe(3);
    expect(currWeek.completion_pct).toBe(75);
  });

  test('[T1-F12-03] Heatmap returns exact heatmap_weeks * 7 cells ending today with intensity level in 0..4', async ({
    ipcBridge,
  }) => {
    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Daily Coding', cadence: 'weekly', target_count: 7 },
      },
    );

    await ipcBridge.setClock('2026-05-03T12:00:00Z');
    await ipcBridge.invoke('add_strategic_checkin', { goal_id: goal.id, delta: 1 });

    await ipcBridge.setClock('2026-05-04T12:00:00Z');
    await ipcBridge.invoke('add_strategic_checkin', { goal_id: goal.id, delta: 4 });

    const analytics = await ipcBridge.invoke<GoalAnalyticsDto>('get_goal_analytics', {
      goal_id: goal.id,
      periods: 4,
      heatmap_weeks: 8,
    });

    expect(analytics.heatmap).toHaveLength(56);
    expect(analytics.heatmap[analytics.heatmap.length - 1]).toEqual({
      date: '2026-05-04',
      count: 4,
      level: 4,
    });
    expect(analytics.heatmap[analytics.heatmap.length - 2]).toEqual({
      date: '2026-05-03',
      count: 1,
      level: 2,
    });
    for (const cell of analytics.heatmap) {
      expect([0, 1, 2, 3, 4]).toContain(cell.level);
    }
  });

  test('[T1-F12-04] Mid-period pace indicator classifies Behind and transitions to On Track when expected linear pace is met', async ({
    ipcBridge,
  }) => {
    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Midweek Pace Check', cadence: 'weekly', target_count: 10 },
      },
    );

    // Exact midpoint of Mon 2026-05-04..Mon 2026-05-11 -> expected = 5.0
    await ipcBridge.setClock('2026-05-07T12:00:00Z');
    await ipcBridge.invoke('add_strategic_checkin', { goal_id: goal.id, delta: 2 });

    const behind = await ipcBridge.invoke<GoalAnalyticsDto>('get_goal_analytics', {
      goal_id: goal.id,
    });
    expect(behind.pace.expected).toBe(5);
    expect(behind.pace.actual).toBe(2);
    expect(behind.pace.status).toBe('Behind');
    expect(behind.pace.delta).toBe(-3);

    await ipcBridge.invoke('add_strategic_checkin', { goal_id: goal.id, delta: 3 });
    const onTrack = await ipcBridge.invoke<GoalAnalyticsDto>('get_goal_analytics', {
      goal_id: goal.id,
    });
    expect(onTrack.pace.actual).toBe(5);
    expect(onTrack.pace.status).toBe('On Track');
    expect(onTrack.pace.delta).toBe(0);
  });

  test('[T1-F12-05] Mid-period pace indicator classifies Ahead when actual exceeds expected + tolerance with positive delta', async ({
    ipcBridge,
  }) => {
    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        input: { title: 'Ahead Pace Check', cadence: 'weekly', target_count: 10 },
      },
    );

    await ipcBridge.setClock('2026-05-07T12:00:00Z');
    await ipcBridge.invoke('add_strategic_checkin', { goal_id: goal.id, delta: 8 });

    const ahead = await ipcBridge.invoke<GoalAnalyticsDto>('get_goal_analytics', {
      goal_id: goal.id,
    });
    expect(ahead.pace.expected).toBe(5);
    expect(ahead.pace.actual).toBe(8);
    expect(ahead.pace.delta).toBe(3);
    expect(ahead.pace.status).toBe('Ahead');
  });
});
