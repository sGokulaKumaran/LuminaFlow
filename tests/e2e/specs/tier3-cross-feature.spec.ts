import type { Page } from '@playwright/test';
import { expect, test, type IpcBridgeHelper } from '../harness/fixtures.ts';
import type {
  AiStreamEvent,
  AppError,
  AppSettingsDto,
  ChatMessageDto,
  ChatSessionDto,
  CompleteTaskResultDto,
  DownloadProgressEvent,
  ExportResultDto,
  GoalAnalyticsDto,
  InlineAiResultDto,
  LlamaServerStatusDto,
  LocalModelDto,
  NotebookDto,
  NoteSearchResultDto,
  PageDetailDto,
  PageSummaryDto,
  ProviderKeyStatusDto,
  SectionDto,
  StrategicGoalWithAnalyticsDto,
  SubtaskDto,
  TagDto,
  TaskDto,
  TauriInternalsLike,
} from '../harness/tauri-ipc-mock.ts';

async function reloadAndWait(page: Page): Promise<void> {
  await page.reload();
  await page.getByTestId('nav-notes').waitFor({ state: 'visible' });
}

async function invokeWithChannel<TResult, TEvent>(
  page: Page,
  cmd: string,
  args: Record<string, unknown>,
  channelArgKey = 'channel',
): Promise<{ result: TResult; events: TEvent[] }> {
  return page.evaluate(
    async ({ command, payload, key }) => {
      const w = window as unknown as {
        __TAURI_INTERNALS__?: TauriInternalsLike;
      };
      const internals = w.__TAURI_INTERNALS__;
      if (!internals) {
        throw new Error('__TAURI_INTERNALS__ is not available on this page');
      }
      const events: TEvent[] = [];
      let cbId = 0;
      cbId = internals.transformCallback((raw: unknown) => {
        if (raw && typeof raw === 'object' && 'index' in raw) {
          const env = raw as { index: number; end?: boolean; message?: TEvent };
          if ('end' in env) {
            internals.unregisterCallback(cbId);
            return;
          }
          if (env.message !== undefined) {
            events.push(env.message);
          }
          return;
        }
        events.push(raw as TEvent);
      });
      const result = (await internals.invoke(command, {
        ...payload,
        [key]: `__CHANNEL__:${cbId}`,
      })) as TResult;
      return { result, events };
    },
    { command: cmd, payload: args, key: channelArgKey },
  );
}

async function invokeExpectError(
  page: Page,
  cmd: string,
  args: Record<string, unknown>,
): Promise<AppError> {
  return page.evaluate(
    async ({ command, payload }) => {
      const w = window as unknown as {
        __TAURI_INTERNALS__?: TauriInternalsLike;
      };
      if (!w.__TAURI_INTERNALS__) {
        throw new Error('__TAURI_INTERNALS__ is not available on this page');
      }
      try {
        await w.__TAURI_INTERNALS__.invoke(command, payload);
      } catch (err) {
        const appErr = err as Partial<AppError>;
        return {
          code: String(appErr.code ?? 'UNKNOWN'),
          message: String(appErr.message ?? String(err)),
        };
      }
      throw new Error(`Expected IPC command "${command}" to reject, but it resolved`);
    },
    { command: cmd, payload: args },
  );
}

async function createNotebookInUi(page: Page, title: string): Promise<void> {
  const hasRealNotes = (await page.getByTestId('notes-workspace').count()) > 0;
  if (hasRealNotes) {
    await page.getByTestId('create-notebook-btn').click();
    await page.getByTestId('new-notebook-input').fill(title);
    await page.getByTestId('new-notebook-submit').click();
  } else {
    await page.locator('#new-notebook-title').fill(title);
    await page.locator('#create-notebook-btn').click();
  }
  await expect(page.getByTestId('workspace-notes')).toContainText(title);
}

async function createTaskInUi(page: Page, title: string): Promise<void> {
  const hasMockInput = (await page.locator('#new-task-title').count()) > 0;
  if (hasMockInput) {
    await page.locator('#new-task-title').fill(title);
    await page.locator('#create-task-btn').click();
    await expect(page.getByTestId('workspace-todo')).toContainText(title);
  } else {
    await page.evaluate(async (t) => {
      const w = window as unknown as { __TAURI_INTERNALS__: TauriInternalsLike };
      await w.__TAURI_INTERNALS__.invoke('create_task', { input: { title: t } });
    }, title);
  }
}

async function assertThemeState(
  page: Page,
  ipcBridge: IpcBridgeHelper,
  expected: 'dark' | 'light',
): Promise<void> {
  const settings = await ipcBridge.invoke<AppSettingsDto>('get_settings');
  expect(settings.theme).toBe(expected);
  const bgColor = await page.evaluate(
    () => getComputedStyle(document.body).backgroundColor,
  );
  expect(bgColor).toBe(
    expected === 'dark' ? 'rgb(20, 20, 19)' : 'rgb(248, 250, 252)',
  );
}

test.describe('Tier 3: Pairwise Cross-Feature Interactions [T3-PAIR]', () => {
  test('[T3-PAIR-01] Notes Inline AI extract_todos -> Hybrid Auto-Router -> Tactical Smart Views (Inbox to Today)', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset({
      clock: '2026-05-04T09:00:00Z',
      settings: {
        enable_local_models: true,
        enable_only_local_models: false,
      },
      api_keys: { gemini: 'gem-key' },
      local_models: [
        {
          id: 'model-fast-1',
          name: 'lfm3-fast',
          family: 'lfm3',
          file_path: 'C:\\models\\lfm3-fast.gguf',
          size_bytes: 1024,
          capability_tag: 'fast',
          ctx_size: 8192,
          gpu_layers: 99,
          is_active: true,
          created_at: '2026-05-04T08:00:00Z',
        },
      ],
      llama_server: {
        binary_installed: true,
        binary_path: '%APPDATA%\\LuminaFlow\\bin\\llama-server.exe',
        running: true,
        port: 11435,
        active_model_id: 'model-fast-1',
      },
    });

    const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
      title: 'Engineering',
    });
    const sec = await ipcBridge.invoke<SectionDto>('create_section', {
      notebook_id: nb.id,
      title: 'Specs',
    });
    const specPage = await ipcBridge.invoke<PageDetailDto>('create_page', {
      section_id: sec.id,
      title: 'Sprint Action Items',
      plain_text: '- Draft RFC\n- Benchmark FTS5',
    });

    const { result, events } = await invokeWithChannel<
      InlineAiResultDto,
      AiStreamEvent
    >(page, 'run_inline_ai_action', {
      action: 'extract_todos',
      text: '- Draft RFC\n- Benchmark FTS5',
      page_id: specPage.id,
    });

    const routeEvt = events.find((e) => e.type === 'route_selected');
    expect(routeEvt).toEqual({
      type: 'route_selected',
      provider: 'llama_server',
      model: 'lfm3-fast',
      intent: 'Fast',
      is_local: true,
    });
    expect(events.some((e) => e.type === 'done')).toBe(true);
    expect(result.is_local).toBe(true);
    expect(result.provider).toBe('llama_server');
    expect(result.created_tasks.map((t) => t.title)).toEqual([
      'Draft RFC',
      'Benchmark FTS5',
    ]);

    const inboxBefore = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'inbox',
    });
    expect(inboxBefore).toHaveLength(2);
    expect(inboxBefore.every((t) => t.is_inbox)).toBe(true);

    const benchTask = inboxBefore.find((t) => t.title === 'Benchmark FTS5')!;
    const updated = await ipcBridge.invoke<TaskDto>('update_task', {
      id: benchTask.id,
      due_at: '2026-05-04T17:00:00Z',
    });
    expect(updated.is_inbox).toBe(false);

    const inboxAfter = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'inbox',
    });
    expect(inboxAfter.map((t) => t.title)).toEqual(['Draft RFC']);

    const todayTasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'today',
    });
    expect(todayTasks.map((t) => t.title)).toEqual(['Benchmark FTS5']);

    await reloadAndWait(page);
    await lumina.navigate('todo');
    await expect(page.getByTestId('workspace-todo')).toContainText(
      'Benchmark FTS5',
    );
  });

  test('[T3-PAIR-02] Tactical Task Completion (strategic_goal_id) -> Strategic +1 Auto-Link -> Chart, Heatmap & Pace', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset({
      clock: '2026-05-04T12:00:00Z',
    });

    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        title: 'Weekly Deep Work Sessions',
        cadence: 'weekly',
        target_count: 3,
        unit: 'sessions',
      },
    );
    const task = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Complete Architecture Review',
        strategic_goal_id: goal.id,
        due_at: '2026-05-04T18:00:00Z',
      },
    });

    await reloadAndWait(page);
    await lumina.navigate('todo');
    const completeBtn = page.locator(
      `.complete-task-btn[data-task-id="${task.id}"]`,
    );
    await expect(completeBtn).toBeVisible();
    await completeBtn.click();
    await expect(completeBtn).toHaveText('Reopen');

    // Second complete call must be idempotent (no duplicate +1 check-in)
    const secondComplete = await ipcBridge.invoke<CompleteTaskResultDto>(
      'complete_task',
      { id: task.id, completed: true },
    );
    expect(secondComplete.goal_progress?.pace.actual).toBe(1);

    const analyticsAfterDone = await ipcBridge.invoke<GoalAnalyticsDto>(
      'get_goal_analytics',
      { goal_id: goal.id, periods: 4, heatmap_weeks: 4 },
    );
    expect(analyticsAfterDone.pace.actual).toBe(1);
    expect(analyticsAfterDone.pace.status).toBe('Ahead');
    expect(analyticsAfterDone.period_series).toHaveLength(4);
    expect(analyticsAfterDone.period_series[3].actual).toBe(1);
    expect(analyticsAfterDone.period_series[3].completion_pct).toBe(33);
    const todayCellDone =
      analyticsAfterDone.heatmap[analyticsAfterDone.heatmap.length - 1];
    expect(todayCellDone.date).toBe('2026-05-04');
    expect(todayCellDone.count).toBe(1);
    expect(todayCellDone.level).toBeGreaterThanOrEqual(1);

    // Uncomplete via UI toggle -> reverts +1 auto check-in
    await completeBtn.click();
    await expect(completeBtn).toHaveText('Complete');

    const analyticsReverted = await ipcBridge.invoke<GoalAnalyticsDto>(
      'get_goal_analytics',
      { goal_id: goal.id, periods: 4, heatmap_weeks: 4 },
    );
    expect(analyticsReverted.pace.actual).toBe(0);
    expect(
      analyticsReverted.heatmap[analyticsReverted.heatmap.length - 1].count,
    ).toBe(0);
  });

  test('[T3-PAIR-03] Global Command Palette (Ctrl+K) + TipTap Focus + OneNote Hierarchy & FTS5 Discovery', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset();

    await createNotebookInUi(page, 'Platform');
    const notebooks = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
    const platformNb = notebooks.find((n) => n.title === 'Platform')!;
    const kernelSec = await ipcBridge.invoke<SectionDto>('create_section', {
      notebook_id: platformNb.id,
      title: 'Kernel',
    });
    const walPage = await ipcBridge.invoke<PageDetailDto>('create_page', {
      section_id: kernelSec.id,
      title: 'WAL Mode',
      plain_text: 'SQLite write ahead log tuning',
    });

    const editorCount = await page.locator('.ProseMirror').count();
    if (editorCount > 0) {
      await page.locator('.ProseMirror').first().click();
    }

    await lumina.toggleCommandPalette();
    await expect(page.getByTestId('command-palette')).toBeVisible();
    await expect(page.getByTestId('command-palette-input')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('command-palette')).toBeHidden();

    const hits = await ipcBridge.invoke<NoteSearchResultDto[]>('search_notes', {
      query: 'write ahead',
    });
    expect(hits).toHaveLength(1);
    expect(hits[0].page_id).toBe(walPage.id);
    expect(hits[0].notebook_id).toBe(platformNb.id);
    expect(hits[0].section_id).toBe(kernelSec.id);
    expect(hits[0].snippet).toContain('[write]');
  });

  test('[T3-PAIR-04] Tray Quick Add (tray://quick-add-task) -> Reminder/Due Metadata -> Quiet Hours Wraparound Scheduler', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset({
      clock: '2026-05-04T23:30:00Z',
      settings: {
        quiet_hours_enabled: true,
        quiet_hours_start: '22:00',
        quiet_hours_end: '08:00',
        due_soon_minutes: 15,
      },
    });

    await ipcBridge.emitTrayQuickAdd();
    await expect(page.getByTestId('quick-add-modal')).toBeVisible();
    await page.getByTestId('quick-add-input').fill('Verify backup');
    await page.getByTestId('quick-add-submit').click();
    await expect(page.getByTestId('quick-add-modal')).toBeHidden();

    const inbox = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'inbox',
    });
    const backupTask = inbox.find((t) => t.title === 'Verify backup')!;
    expect(backupTask).toBeTruthy();

    await ipcBridge.invoke('update_task', {
      id: backupTask.id,
      reminder_at: '2026-05-04T23:25:00Z',
      due_at: '2026-05-05T08:10:00Z',
    });

    const tick1 = await ipcBridge.runSchedulerTick();
    expect(tick1).toHaveLength(1);
    expect(tick1[0].category).toBe('reminder');
    expect(tick1[0].suppressed).toBe(true);
    expect(tick1[0].task_id).toBe(backupTask.id);

    // 08:00:00Z is outside Quiet Hours (< endMin) and within 15m of 08:10:00Z due_at
    await ipcBridge.setClock('2026-05-05T08:00:00Z');
    const tick2 = await ipcBridge.runSchedulerTick();
    expect(tick2).toHaveLength(1);
    expect(tick2[0].category).toBe('due_soon');
    expect(tick2[0].suppressed).toBe(false);

    // Subsequent tick must not re-fire reminder or due_soon
    await ipcBridge.setClock('2026-05-05T08:02:00Z');
    const tick3 = await ipcBridge.runSchedulerTick();
    expect(tick3).toHaveLength(0);
  });

  test('[T3-PAIR-05] Local Model Toggles + Circuit Breaker Failover (429 Cloud -> OpenRouter) + Agentic create_task', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset({
      clock: '2026-05-04T14:00:00Z',
      api_keys: { gemini: 'gem-1', openrouter: 'or-1' },
      settings: { enable_local_models: false, enable_only_local_models: false },
      local_models: [
        {
          id: 'model-local-1',
          name: 'llama-3.2',
          family: 'llama',
          file_path: 'C:\\models\\llama-3.2.gguf',
          size_bytes: 2048,
          capability_tag: 'fast',
          ctx_size: 8192,
          gpu_layers: 99,
          is_active: true,
          created_at: '2026-05-04T13:00:00Z',
        },
      ],
      llama_server: {
        binary_installed: true,
        binary_path: '%APPDATA%\\LuminaFlow\\bin\\llama-server.exe',
        running: true,
        port: 11435,
        active_model_id: 'model-local-1',
      },
    });
    await reloadAndWait(page);

    await lumina.navigate('chat');
    await expect(
      page.getByTestId('workspace-chat').locator('select'),
    ).toHaveCount(0);
    await page.getByTestId('toggle-enable-local-models').check();
    await expect(
      page.getByTestId('toggle-enable-local-models'),
    ).toBeChecked();

    await ipcBridge.injectFault('gemini', { kind: 'http_error', status: 429 });
    await ipcBridge.queueToolCall('create_task', {
      title: 'Failover task',
      priority: 1,
    });

    await page
      .getByTestId('chat-input')
      .fill('Analyze architecture strategy and create a priority task');
    await page.getByTestId('chat-send').click();

    await expect(page.getByTestId('chat-route-badge')).toContainText(
      'openrouter',
    );
    await expect(page.getByTestId('chat-messages')).toContainText(
      'create_task',
    );

    const breaker = await ipcBridge.getCircuitBreakerState('gemini');
    expect(breaker.state).toBe('Open');
    expect(breaker.cooldown_secs).toBe(15);
    expect(breaker.consecutive_failures).toBe(1);

    const allTasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
    });
    const failoverTask = allTasks.find((t) => t.title === 'Failover task');
    expect(failoverTask).toBeTruthy();
    expect(failoverTask?.priority).toBe(1);

    await reloadAndWait(page);
    await lumina.navigate('todo');
    await expect(page.getByTestId('workspace-todo')).toContainText(
      'Failover task',
    );
  });

  test('[T3-PAIR-06] Theme Toggle (dark <-> light) + Left Rail + Ctrl+J Slide-Over + Task Persistence Across Reload', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset();
    await reloadAndWait(page);

    await assertThemeState(page, ipcBridge, 'dark');

    await lumina.toggleTheme();
    await assertThemeState(page, ipcBridge, 'light');

    await lumina.toggleAiSlideOver();
    await expect(page.getByTestId('ai-slide-over')).toBeVisible();

    await lumina.navigate('todo');
    await expect(page.getByTestId('workspace-todo')).toBeVisible();
    await createTaskInUi(page, 'Dark/Light continuity');

    await lumina.toggleAiSlideOver();
    await expect(page.getByTestId('ai-slide-over')).toBeHidden();

    await reloadAndWait(page);
    await assertThemeState(page, ipcBridge, 'light');

    await lumina.navigate('todo');
    await expect(page.getByTestId('workspace-todo')).toContainText(
      'Dark/Light continuity',
    );
    const tasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
    });
    expect(tasks.some((t) => t.title === 'Dark/Light continuity')).toBe(true);
  });

  test('[T3-PAIR-07] Shared Tags (page_tags & task_tags) + FTS5 Tag Filter + Notes Markdown/JSON Export', async ({
    lumina,
    ipcBridge,
  }) => {
    await lumina.goto();
    await ipcBridge.reset();

    const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
      title: 'Backend Docs',
    });
    const sec = await ipcBridge.invoke<SectionDto>('create_section', {
      notebook_id: nb.id,
      title: 'Contracts',
    });
    const apiPage = await ipcBridge.invoke<PageDetailDto>('create_page', {
      section_id: sec.id,
      title: 'API Spec',
      plain_text: 'REST and IPC contract Spec',
    });
    await ipcBridge.invoke<PageDetailDto>('create_page', {
      section_id: sec.id,
      title: 'UI Spec',
      plain_text: 'Design tokens Spec',
    });
    const task = await ipcBridge.invoke<TaskDto>('create_task', {
      input: { title: 'Write API tests' },
    });

    const assignedPageTags = await ipcBridge.invoke<string[]>('set_page_tags', {
      page_id: apiPage.id,
      tags: ['Backend', 'backend', 'P0'],
    });
    expect(assignedPageTags).toEqual(['Backend', 'P0']);

    await ipcBridge.invoke<TaskDto>('update_task', {
      id: task.id,
      tags: ['Backend'],
    });

    const allTags = await ipcBridge.invoke<TagDto[]>('list_all_tags');
    expect(allTags.map((t) => t.name)).toEqual(['Backend', 'P0']);

    const noteResults = await ipcBridge.invoke<NoteSearchResultDto[]>(
      'search_notes',
      { query: 'Spec', tag: 'backend' },
    );
    expect(noteResults).toHaveLength(1);
    expect(noteResults[0].title).toBe('API Spec');

    const taggedTasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
      tag: 'BACKEND',
    });
    expect(taggedTasks.map((t) => t.title)).toEqual(['Write API tests']);

    const mdExport = await ipcBridge.invoke<ExportResultDto>('export_notes', {
      scope: 'page',
      id: apiPage.id,
      format: 'markdown',
    });
    expect(mdExport.content).toContain('Tags: #Backend #P0');

    const jsonExport = await ipcBridge.invoke<ExportResultDto>('export_notes', {
      scope: 'page',
      id: apiPage.id,
      format: 'json',
    });
    const parsed = JSON.parse(jsonExport.content) as {
      scope: string;
      page: PageDetailDto;
    };
    expect(parsed.scope).toBe('page');
    expect(parsed.page.tags).toEqual(['Backend', 'P0']);
  });

  test('[T3-PAIR-08] Nested Subpages (parent_page_id) + Recursive Cascade Delete + FTS5 Sync + Scoped Export', async ({
    lumina,
    ipcBridge,
  }) => {
    await lumina.goto();
    await ipcBridge.reset();

    const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
      title: 'Docs',
    });
    const sec = await ipcBridge.invoke<SectionDto>('create_section', {
      notebook_id: nb.id,
      title: 'Guides',
    });
    const parent = await ipcBridge.invoke<PageDetailDto>('create_page', {
      section_id: sec.id,
      title: 'Parent Guide',
      plain_text: 'Top level guide',
    });
    const child = await ipcBridge.invoke<PageDetailDto>('create_page', {
      section_id: sec.id,
      parent_page_id: parent.id,
      title: 'Child Guide',
      plain_text: 'Intermediate section',
    });
    const leaf = await ipcBridge.invoke<PageDetailDto>('create_page', {
      section_id: sec.id,
      parent_page_id: child.id,
      title: 'Leaf Guide',
      plain_text: 'Deep detail about quantumleaf internals',
    });
    await ipcBridge.invoke('set_page_tags', {
      page_id: leaf.id,
      tags: ['leaf-tag'],
    });

    const initialHits = await ipcBridge.invoke<NoteSearchResultDto[]>(
      'search_notes',
      { query: 'quantumleaf' },
    );
    expect(initialHits).toHaveLength(1);
    expect(initialHits[0].page_id).toBe(leaf.id);

    const mdExport = await ipcBridge.invoke<ExportResultDto>('export_notes', {
      scope: 'page',
      id: parent.id,
      format: 'markdown',
    });
    expect(mdExport.content).toContain('# Parent Guide');
    expect(mdExport.content).toContain('# Child Guide');
    expect(mdExport.content).toContain('# Leaf Guide');

    const jsonExport = await ipcBridge.invoke<ExportResultDto>('export_notes', {
      scope: 'page',
      id: parent.id,
      format: 'json',
    });
    const parsed = JSON.parse(jsonExport.content) as {
      page: PageDetailDto;
      subpages: PageDetailDto[];
    };
    expect(parsed.page.title).toBe('Parent Guide');
    expect(parsed.subpages.map((p) => p.title)).toEqual([
      'Child Guide',
      'Leaf Guide',
    ]);

    await ipcBridge.invoke('delete_page', { id: parent.id });

    const remainingPages = await ipcBridge.invoke<PageSummaryDto[]>(
      'list_pages',
      { section_id: sec.id },
    );
    expect(remainingPages).toEqual([]);

    const hitsAfterDelete = await ipcBridge.invoke<NoteSearchResultDto[]>(
      'search_notes',
      { query: 'quantumleaf' },
    );
    expect(hitsAfterDelete).toEqual([]);
  });

  test('[T3-PAIR-09] Strategic Goal Cadences + Manual Check-Ins + Pace Digest Scheduler + Quiet Hours', async ({
    lumina,
    ipcBridge,
  }) => {
    await lumina.goto();
    await ipcBridge.reset({
      clock: '2026-05-07T10:00:00Z',
    });

    const goalA = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        title: 'Weekly Algorithms',
        cadence: 'weekly',
        target_count: 5,
        digest_per_week: 3,
        unit: 'problems',
      },
    );
    await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        title: 'Monthly Writing',
        cadence: 'monthly',
        target_count: 10,
        digest_per_week: 0,
      },
    );
    const goalC = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        title: 'Archived Goal',
        cadence: 'weekly',
        target_count: 3,
        digest_per_week: 3,
      },
    );
    await ipcBridge.invoke('update_strategic_goal', {
      id: goalC.id,
      is_archived: true,
    });

    const afterCheckin = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'add_strategic_checkin',
      {
        goal_id: goalA.id,
        delta: 1,
        note: 'Thursday sprint',
      },
    );
    expect(afterCheckin.analytics.pace.actual).toBe(1);
    expect(afterCheckin.analytics.pace.expected).toBeGreaterThan(2.4);
    expect(afterCheckin.analytics.pace.status).toBe('Behind');

    const tick1 = await ipcBridge.runSchedulerTick();
    expect(tick1).toHaveLength(1);
    expect(tick1[0].category).toBe('pace_digest');
    expect(tick1[0].goal_id).toBe(goalA.id);
    expect(tick1[0].suppressed).toBe(false);
    expect(tick1[0].body).toContain('Behind');

    // +24h < (7/3)*24h = 56h -> interval guard suppresses digest
    await ipcBridge.setClock('2026-05-08T10:00:00Z');
    const tick2 = await ipcBridge.runSchedulerTick();
    expect(tick2).toHaveLength(0);

    // +85h >= 56h and 23:00Z is inside Quiet Hours (22:00-08:00)
    await ipcBridge.setClock('2026-05-10T23:00:00Z');
    const tick3 = await ipcBridge.runSchedulerTick();
    expect(tick3).toHaveLength(1);
    expect(tick3[0].category).toBe('pace_digest');
    expect(tick3[0].suppressed).toBe(true);
  });

  test('[T3-PAIR-10] LuminaLogo Kinetic States + Channel Streaming + Persistent Chat Session History', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset({
      api_keys: { gemini: 'gem-key' },
    });

    await lumina.navigate('chat');
    expect(await lumina.getLogoState()).toBe('idle');

    await ipcBridge.setNextAiResponse({
      chunks: ['Alpha ', 'Beta ', 'Gamma'],
      toolCalls: [{ name: 'list_tasks', arguments: { smart_view: 'all' } }],
    });

    await page.getByTestId('chat-input').fill('List my tasks');
    await page.getByTestId('chat-send').click();

    await expect(page.getByTestId('chat-messages')).toContainText(
      'Alpha Beta Gamma',
    );
    expect(await lumina.getLogoState()).toBe('idle');

    const sessions = await ipcBridge.invoke<ChatSessionDto[]>(
      'list_chat_sessions',
    );
    expect(sessions).toHaveLength(1);

    // Verify Channel event ordering directly on a follow-up turn
    const { events } = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      {
        session_id: sessions[0].id,
        prompt: 'Summarize task status',
      },
    );
    expect(events[0].type).toBe('route_selected');
    expect(events.some((e) => e.type === 'text_delta')).toBe(true);
    expect(events[events.length - 1].type).toBe('done');

    await reloadAndWait(page);
    await lumina.navigate('chat');
    expect(await lumina.getLogoState()).toBe('idle');

    const sessionsAfterReload = await ipcBridge.invoke<ChatSessionDto[]>(
      'list_chat_sessions',
    );
    expect(sessionsAfterReload).toHaveLength(1);
    const messagesAfterReload = await ipcBridge.invoke<ChatMessageDto[]>(
      'get_chat_messages',
      { session_id: sessionsAfterReload[0].id },
    );
    expect(messagesAfterReload).toHaveLength(4);
    const firstAssistant = messagesAfterReload.find(
      (m) => m.role === 'assistant' && m.content === 'Alpha Beta Gamma',
    );
    expect(firstAssistant?.provider).toBe('gemini');
    expect(firstAssistant?.tool_calls_json).toContain('list_tasks');
  });

  test('[T3-PAIR-11] SQLite/Settings Core + Notebook Cascade Delete + Local GGUF Magic Validation & Registry', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset();

    await ipcBridge.registerVirtualFile('C:\\models\\corrupt.gguf', 'PLAIN_TEXT');
    await ipcBridge.registerVirtualFile(
      'C:\\models\\mistral-7b.gguf',
      [0x47, 0x47, 0x55, 0x46, 3, 0, 0, 0],
    );

    const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
      title: 'TempNB',
    });
    const sec = await ipcBridge.invoke<SectionDto>('create_section', {
      notebook_id: nb.id,
      title: 'Sec',
    });
    await ipcBridge.invoke<PageDetailDto>('create_page', {
      section_id: sec.id,
      title: 'Pg',
    });

    await ipcBridge.invoke('update_settings', {
      patch: { due_soon_minutes: 25, llama_server_port: 11500 },
    });

    const corruptErr = await invokeExpectError(page, 'import_local_model', {
      file_path: 'C:\\models\\corrupt.gguf',
    });
    expect(corruptErr.code).toBe('VALIDATION_ERROR');

    const validModel = await ipcBridge.invoke<LocalModelDto>(
      'import_local_model',
      {
        file_path: 'C:\\models\\mistral-7b.gguf',
        family: 'mistral',
        capability_tag: 'reasoning',
      },
    );
    expect(validModel.is_active).toBe(true);
    expect(validModel.family).toBe('mistral');

    await ipcBridge.invoke('delete_notebook', { id: nb.id });
    const sectionsLeft = await ipcBridge.invoke<SectionDto[]>('list_sections', {
      notebook_id: nb.id,
    });
    expect(sectionsLeft).toEqual([]);

    await reloadAndWait(page);
    const notebooksAfter = await ipcBridge.invoke<NotebookDto[]>(
      'list_notebooks',
    );
    expect(notebooksAfter.some((n) => n.title === 'TempNB')).toBe(false);

    const settingsAfter = await ipcBridge.invoke<AppSettingsDto>(
      'get_settings',
    );
    expect(settingsAfter.due_soon_minutes).toBe(25);
    expect(settingsAfter.llama_server_port).toBe(11500);

    const modelsAfter = await ipcBridge.invoke<LocalModelDto[]>(
      'list_local_models',
    );
    expect(modelsAfter.some((m) => m.name === 'mistral-7b')).toBe(true);
  });

  test('[T3-PAIR-12] TipTap Complex Blocks + Agentic append_to_note + GFM Markdown & JSON Export', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset({
      api_keys: { gemini: 'gem-key' },
    });

    const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
      title: 'Specs',
    });
    const sec = await ipcBridge.invoke<SectionDto>('create_section', {
      notebook_id: nb.id,
      title: 'Blocks',
    });

    const tiptapDoc = {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: 'Overview' }],
        },
        {
          type: 'codeBlock',
          attrs: { language: 'md' },
          content: [{ type: 'text', text: 'line1\n```js\ncode\n```' }],
        },
        {
          type: 'callout',
          attrs: { variant: 'warning' },
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Watch out' }],
            },
          ],
        },
        {
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              attrs: { checked: true },
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'Done item' }],
                },
              ],
            },
            {
              type: 'taskItem',
              attrs: { checked: false },
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'Open item' }],
                },
              ],
            },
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
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'Col A' }],
                    },
                  ],
                },
                {
                  type: 'tableHeader',
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'Col B' }],
                    },
                  ],
                },
              ],
            },
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableCell',
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'a|b' }],
                    },
                  ],
                },
                {
                  type: 'tableCell',
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'val' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    const notePage = await ipcBridge.invoke<PageDetailDto>('create_page', {
      section_id: sec.id,
      title: 'Block Fidelity',
      content_json: JSON.stringify(tiptapDoc),
    });

    await lumina.navigate('chat');
    await ipcBridge.queueToolCall('append_to_note', {
      page_id: notePage.id,
      markdown_body: '## Addendum\nFollow-up verified.',
    });
    await page.getByTestId('chat-input').fill('Append verification note');
    await page.getByTestId('chat-send').click();
    await expect(page.getByTestId('chat-messages')).toContainText(
      'append_to_note',
    );

    const md = await ipcBridge.invoke<ExportResultDto>('export_notes', {
      scope: 'page',
      id: notePage.id,
      format: 'markdown',
    });
    expect(md.content).toContain('## Overview');
    expect(md.content).toContain('````md');
    expect(md.content).toContain('> [!WARNING]\n> Watch out');
    expect(md.content).toContain('- [x] Done item');
    expect(md.content).toContain('- [ ] Open item');
    expect(md.content).toContain('| a\\|b | val |');
    expect(md.content).toContain('## Addendum');
    expect(md.content).toContain('Follow-up verified.');

    const jsonRes = await ipcBridge.invoke<ExportResultDto>('export_notes', {
      scope: 'page',
      id: notePage.id,
      format: 'json',
    });
    const parsed = JSON.parse(jsonRes.content) as { page: PageDetailDto };
    expect(parsed.page.plain_text).toContain('Follow-up verified.');
    expect(parsed.page.content_json).toContain('Addendum');
  });

  test('[T3-PAIR-13] Ctrl+J Slide-Over + QuickAddModal Overlay Coexistence + trigger_test_notification', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset({
      clock: '2026-05-04T11:00:00Z',
      settings: { quiet_hours_enabled: false },
    });

    await lumina.toggleAiSlideOver();
    await expect(page.getByTestId('ai-slide-over')).toBeVisible();

    await ipcBridge.emitTrayQuickAdd();
    await expect(page.getByTestId('quick-add-modal')).toBeVisible();
    await page.getByTestId('quick-add-input').fill('Overlay task');
    await page.getByTestId('quick-add-submit').click();
    await expect(page.getByTestId('quick-add-modal')).toBeHidden();

    await lumina.toggleAiSlideOver();
    await expect(page.getByTestId('ai-slide-over')).toBeHidden();

    await ipcBridge.invoke('trigger_test_notification', {
      title: 'Ping',
      body: 'Check',
    });

    const tasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
    });
    expect(tasks.some((t) => t.title === 'Overlay task')).toBe(true);

    const log = await ipcBridge.getNotificationLog();
    expect(log).toHaveLength(1);
    expect(log[0].category).toBe('test');
    expect(log[0].title).toBe('Ping');
    expect(log[0].suppressed).toBe(false);
  });

  test('[T3-PAIR-14] Smart Views (Today/Upcoming/Projects) + Subtasks & Priorities + due_soon_minutes Boundary', async ({
    lumina,
    ipcBridge,
  }) => {
    await lumina.goto();
    await ipcBridge.reset({
      clock: '2026-05-04T12:00:00Z',
      settings: { due_soon_minutes: 15, quiet_hours_enabled: false },
    });

    const taskA = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Task A',
        priority: 1,
        project_name: 'Alpha',
        due_at: '2026-05-04T12:14:00Z',
        subtasks: ['Step 1', 'Step 2'],
      },
    });
    const taskB = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Task B',
        priority: 2,
        due_at: '2026-05-04T12:20:00Z',
      },
    });
    const taskC = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Task C',
        priority: 3,
        due_at: '2026-05-06T09:00:00Z',
      },
    });

    await ipcBridge.invoke<SubtaskDto>('toggle_subtask', {
      id: taskA.subtasks[0].id,
      is_completed: true,
    });

    const today = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'today',
    });
    expect(today.map((t) => t.id)).toEqual([taskA.id, taskB.id]);

    const upcoming = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'upcoming',
    });
    expect(upcoming.map((t) => t.id)).toEqual([taskC.id]);

    const projects = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'projects',
    });
    expect(projects.map((t) => t.id)).toEqual([taskA.id]);
    expect(projects[0].subtasks.filter((s) => s.is_completed)).toHaveLength(1);

    const emitted = await ipcBridge.runSchedulerTick();
    expect(emitted).toHaveLength(1);
    expect(emitted[0].category).toBe('due_soon');
    expect(emitted[0].task_id).toBe(taskA.id);
  });

  test('[T3-PAIR-15] llama-server Provisioning Channel + Local GGUF Activation + Enable Only Local Models Fail-Closed vs Live', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset({
      api_keys: { gemini: 'gem-key' },
    });
    await ipcBridge.registerVirtualFile(
      'C:\\models\\lfm3-local.gguf',
      [0x47, 0x47, 0x55, 0x46, 3, 0, 0, 0],
    );

    await lumina.navigate('settings');
    await page.getByTestId('toggle-enable-only-local-models').check();
    await expect(
      page.getByTestId('toggle-enable-only-local-models'),
    ).toBeChecked();

    const session = await ipcBridge.invoke<ChatSessionDto>(
      'create_chat_session',
      { title: 'Offline Check' },
    );
    const localOnlyErr = await invokeExpectError(page, 'send_chat_message', {
      session_id: session.id,
      prompt: 'Plan Q3 roadmap',
    });
    expect(localOnlyErr.code).toBe('LOCAL_ONLY_UNAVAILABLE');

    const { result: provStatus, events: dlEvents } = await invokeWithChannel<
      LlamaServerStatusDto,
      DownloadProgressEvent
    >(page, 'provision_llama_server', { variant: 'vulkan' });
    expect(provStatus.binary_installed).toBe(true);
    expect(dlEvents.map((e) => e.stage)).toEqual([
      'resolving',
      'downloading',
      'extracting',
      'completed',
    ]);

    await ipcBridge.invoke<LocalModelDto>('import_local_model', {
      file_path: 'C:\\models\\lfm3-local.gguf',
      family: 'lfm3',
      capability_tag: 'reasoning',
    });
    const started = await ipcBridge.invoke<LlamaServerStatusDto>(
      'start_llama_server',
    );
    expect(started.running).toBe(true);

    await lumina.navigate('chat');
    await page
      .getByTestId('chat-input')
      .fill('Plan my Q3 architecture tradeoffs');
    await page.getByTestId('chat-send').click();

    await expect(page.getByTestId('chat-route-badge')).toContainText(
      'llama_server',
    );
    await expect(page.getByTestId('chat-messages')).toContainText(
      'llama_server',
    );
    const sessions = await ipcBridge.invoke<ChatSessionDto[]>(
      'list_chat_sessions',
    );
    const chatSession =
      sessions.find((s) => s.title !== 'Offline Check') ?? sessions[0];
    const msgs = await ipcBridge.invoke<ChatMessageDto[]>('get_chat_messages', {
      session_id: chatSession.id,
    });
    const lastAssistant = [...msgs]
      .reverse()
      .find((m) => m.role === 'assistant')!;
    expect(lastAssistant.is_local).toBe(true);
    expect(lastAssistant.provider).toBe('llama_server');
  });

  test('[T3-PAIR-16] Settings <-> Chat Composer Sub-Tray Toggle Synchronization + Persistence', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset();

    await lumina.navigate('settings');
    await page.getByTestId('toggle-enable-local-models').check();
    await expect(
      page.getByTestId('toggle-enable-local-models'),
    ).toBeChecked();
    await expect(
      page.getByTestId('toggle-enable-only-local-models'),
    ).not.toBeChecked();

    await lumina.navigate('chat');
    await expect(
      page.getByTestId('workspace-chat').locator('select'),
    ).toHaveCount(0);
    await expect(
      page.getByTestId('toggle-enable-local-models'),
    ).toBeChecked();
    await page.getByTestId('toggle-enable-only-local-models').check();

    await reloadAndWait(page);
    await lumina.navigate('settings');
    await expect(
      page.getByTestId('toggle-enable-local-models'),
    ).toBeChecked();
    await expect(
      page.getByTestId('toggle-enable-only-local-models'),
    ).toBeChecked();

    const persisted = await ipcBridge.invoke<AppSettingsDto>('get_settings');
    expect(persisted.enable_local_models).toBe(true);
    expect(persisted.enable_only_local_models).toBe(true);
  });

  test('[T3-PAIR-17] Agentic create_note + append_to_note + FTS5 Sanitization (C++, foo:bar, OR) via search_notes', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset({
      api_keys: { gemini: 'gem-key' },
    });

    await lumina.navigate('chat');
    await ipcBridge.queueToolCall('create_note', {
      title: 'C++ FTS Guide',
      markdown_body: '# Intro\nInitial foo:bar notes',
      tags: ['cpp'],
    });
    await page.getByTestId('chat-input').fill('Create a C++ note');
    await page.getByTestId('chat-send').click();
    await expect(page.getByTestId('chat-messages')).toContainText('create_note');

    const notebooks = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
    expect(notebooks).toHaveLength(1);
    const sections = await ipcBridge.invoke<SectionDto[]>('list_sections', {
      notebook_id: notebooks[0].id,
    });
    expect(sections).toHaveLength(1);
    const pages = await ipcBridge.invoke<PageSummaryDto[]>('list_pages', {
      section_id: sections[0].id,
    });
    expect(pages).toHaveLength(1);
    const createdPageId = pages[0].id;

    await ipcBridge.queueToolCall('append_to_note', {
      page_id: createdPageId,
      markdown_body: 'Added benchmark token',
    });
    await ipcBridge.queueToolCall('search_notes', {
      query: 'C++ "foo:bar" OR benchmark *',
    });
    await page
      .getByTestId('chat-input')
      .fill('Append benchmark token and search notes');
    await page.getByTestId('chat-send').click();
    await expect(page.getByTestId('chat-messages')).toContainText(
      'search_notes',
    );

    const updatedPage = await ipcBridge.invoke<PageDetailDto>('get_page', {
      id: createdPageId,
    });
    expect(updatedPage.plain_text).toContain('Added benchmark token');
    expect(updatedPage.content_json).toContain('Added benchmark token');

    const sessions = await ipcBridge.invoke<ChatSessionDto[]>(
      'list_chat_sessions',
    );
    const messages = await ipcBridge.invoke<ChatMessageDto[]>(
      'get_chat_messages',
      { session_id: sessions[0].id },
    );
    const lastAssistant = [...messages]
      .reverse()
      .find((m) => m.role === 'assistant')!;
    const toolResults = JSON.parse(lastAssistant.tool_result_json!) as Array<{
      results?: NoteSearchResultDto[];
    }>;
    expect(toolResults[1].results).toHaveLength(1);
    expect(toolResults[1].results![0].page_id).toBe(createdPageId);
  });

  test('[T3-PAIR-18] Multi-Turn Agentic Tactical-Strategic Chain (goal -> task -> update -> list -> complete)', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset({
      clock: '2026-05-04T15:00:00Z',
      api_keys: { openrouter: 'or-key' },
    });

    await lumina.navigate('chat');
    await ipcBridge.queueToolCall('create_strategic_goal', {
      title: 'Read 4 Papers',
      cadence: 'monthly',
      target_count: 4,
    });
    await page.getByTestId('chat-input').fill('Set monthly paper goal');
    await page.getByTestId('chat-send').click();
    await expect(page.getByTestId('chat-messages')).toContainText(
      'create_strategic_goal',
    );

    const goals = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto[]>(
      'list_strategic_goals',
    );
    expect(goals).toHaveLength(1);
    const goalId = goals[0].id;

    // Turn 2: create linked task via agentic tool, then update/list/complete in Turn 3
    await ipcBridge.queueToolCall('create_task', {
      title: 'Read Attention paper',
      strategic_goal_id: goalId,
      project_name: 'Research',
    });
    await page.getByTestId('chat-input').fill('Add Attention paper task');
    await page.getByTestId('chat-send').click();
    await expect(page.getByTestId('chat-messages')).toContainText('create_task');

    const createdTasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
    });
    const paperTaskId = createdTasks[0].id;

    await ipcBridge.queueToolCall('update_task', {
      task_id: paperTaskId,
      priority: 1,
      due_at: '2026-05-04T18:00:00Z',
    });
    await ipcBridge.queueToolCall('list_tasks', { smart_view: 'today' });
    await ipcBridge.queueToolCall('complete_task', {
      task_id: paperTaskId,
      completed: true,
    });
    await page
      .getByTestId('chat-input')
      .fill('Prioritize for today, verify list, and complete it');
    await page.getByTestId('chat-send').click();
    await expect(page.getByTestId('chat-messages')).toContainText(
      'complete_task',
    );

    const sessions = await ipcBridge.invoke<ChatSessionDto[]>(
      'list_chat_sessions',
    );
    const msgs = await ipcBridge.invoke<ChatMessageDto[]>('get_chat_messages', {
      session_id: sessions[0].id,
    });
    const lastAssistant = [...msgs]
      .reverse()
      .find((m) => m.role === 'assistant')!;
    const results = JSON.parse(lastAssistant.tool_result_json!) as [
      TaskDto,
      { tasks: TaskDto[]; total: number },
      { task: TaskDto; goal_updated: { goal_id: string; new_period_actual: number } | null },
    ];
    expect(results[1].tasks.some((t) => t.id === paperTaskId && t.priority === 1)).toBe(
      true,
    );
    expect(results[2].goal_updated?.new_period_actual).toBe(1);

    const analytics = await ipcBridge.invoke<GoalAnalyticsDto>(
      'get_goal_analytics',
      { goal_id: goalId },
    );
    expect(analytics.pace.actual).toBe(1);
  });

  test('[T3-PAIR-19] Period-Start Zero-Division Guard + Heatmap Clamping + Goal Deletion (SET NULL) + AI Error UI', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset({
      clock: '2026-05-04T00:00:00Z',
    });

    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        title: 'Monday Start Goal',
        cadence: 'weekly',
        target_count: 3,
      },
    );
    const linkedTask = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Surviving Task',
        strategic_goal_id: goal.id,
      },
    });

    const startAnalytics = await ipcBridge.invoke<GoalAnalyticsDto>(
      'get_goal_analytics',
      { goal_id: goal.id },
    );
    expect(startAnalytics.pace.expected).toBe(0);
    expect(startAnalytics.pace.status).toBe('On Track');
    expect(Number.isFinite(startAnalytics.pace.delta)).toBe(true);

    const afterNeg = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'add_strategic_checkin',
      { goal_id: goal.id, delta: -2, note: 'Correction' },
    );
    const todayCell =
      afterNeg.analytics.heatmap[afterNeg.analytics.heatmap.length - 1];
    expect(todayCell.count).toBe(0);
    expect(todayCell.level).toBe(0);

    await ipcBridge.invoke('delete_strategic_goal', { id: goal.id });
    const tasksAfterDelete = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
    });
    const surviving = tasksAfterDelete.find((t) => t.id === linkedTask.id);
    expect(surviving).toBeTruthy();
    expect(surviving?.strategic_goal_id).toBeNull();

    await lumina.navigate('chat');
    await page.getByTestId('chat-input').fill('Test offline error handling');
    await page.getByTestId('chat-send').click();
    await expect(page.getByTestId('chat-messages')).toContainText(
      'No cloud provider API key is configured',
    );
    expect(await lumina.getLogoState()).toBe('idle');
  });

  test('[T3-PAIR-20] Keyring Credential Lifecycle + SseMockServer Gemini/OpenAI Wire Format + 401 vs 429/500 Backoff', async ({
    lumina,
    ipcBridge,
    sseMock,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset({
      clock: '2026-05-04T12:00:00Z',
    });

    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'gemini',
      api_key: 'gem-live-key',
    });
    const statuses1 = await ipcBridge.invoke<ProviderKeyStatusDto[]>(
      'get_provider_key_statuses',
    );
    expect(statuses1).toEqual([
      { provider: 'gemini', configured: true },
      { provider: 'openrouter', configured: false },
      { provider: 'nvidia_nim', configured: false },
      { provider: 'xai_grok', configured: false },
    ]);

    // Verify SseMockServer Gemini ?alt=sse contract (400 without ?alt=sse, 200 with ?alt=sse)
    const missingAltRes = await fetch(
      `${sseMock.getUrl()}/v1beta/models/gemini-2.5-pro:streamGenerateContent`,
      { method: 'POST', body: JSON.stringify({ contents: [] }) },
    );
    expect(missingAltRes.status).toBe(400);

    sseMock.enqueueResponse({
      textChunks: ['Plan'],
      toolCalls: [{ name: 'create_task', arguments: { title: 'SSE Task' } }],
    });
    const geminiRes = await fetch(
      `${sseMock.getUrl()}/v1beta/models/gemini-2.5-pro:streamGenerateContent?alt=sse`,
      { method: 'POST', body: JSON.stringify({ contents: [] }) },
    );
    expect(geminiRes.status).toBe(200);
    const geminiBody = await geminiRes.text();
    expect(geminiBody).toContain('functionCall');
    expect(geminiBody).toContain('"STOP"');

    // Verify OpenAI SSE multi-byte UTF-8 split decoding
    const splitSample = 'Hello 🚀 world';
    const sampleChunkPrefix = Buffer.from(
      'data: {"id":"chatcmpl-mock","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":"Hello ',
      'utf8',
    ).length;
    sseMock.enqueueResponse({
      textChunks: [splitSample],
      splitUtf8AtBytes: [sampleChunkPrefix + 1, sampleChunkPrefix + 2],
    });
    const openaiRes = await fetch(`${sseMock.getUrl()}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'gpt-4o-mini', stream: true }),
    });
    expect(openaiRes.status).toBe(200);
    const reader = openaiRes.body!.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let decodedOpenAi = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      decodedOpenAi += decoder.decode(value, { stream: true });
    }
    decodedOpenAi += decoder.decode();
    expect(decodedOpenAi).not.toContain('\uFFFD');
    expect(decodedOpenAi).toContain('Hello 🚀 world');
    expect(decodedOpenAi).toContain('data: [DONE]');

    // Circuit Breaker Closed -> Open (15s) -> HalfOpen -> Open (30s) vs 401 AUTH_ERROR
    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'openrouter',
      api_key: 'or-backup',
    });
    const session = await ipcBridge.invoke<ChatSessionDto>(
      'create_chat_session',
      { title: 'Breaker Test' },
    );

    await ipcBridge.injectFault('gemini', { kind: 'http_error', status: 429 });
    const msg1 = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      { session_id: session.id, prompt: 'Analyze system health' },
    );
    expect(msg1.result.provider).toBe('openrouter');
    expect(await ipcBridge.getCircuitBreakerState('gemini')).toMatchObject({
      state: 'Open',
      cooldown_secs: 15,
      consecutive_failures: 1,
    });

    await ipcBridge.setClock('2026-05-04T12:00:15Z');
    expect((await ipcBridge.getCircuitBreakerState('gemini')).state).toBe(
      'HalfOpen',
    );

    await ipcBridge.injectFault('gemini', { kind: 'http_error', status: 500 });
    const msg2 = await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      { session_id: session.id, prompt: 'Analyze retry behavior' },
    );
    expect(msg2.result.provider).toBe('openrouter');
    expect(await ipcBridge.getCircuitBreakerState('gemini')).toMatchObject({
      state: 'Open',
      cooldown_secs: 30,
      consecutive_failures: 2,
    });

    await ipcBridge.invoke('delete_provider_api_key', {
      provider: 'openrouter',
    });
    await ipcBridge.setClock('2026-05-04T12:00:45Z');
    await ipcBridge.injectFault('gemini', { kind: 'http_error', status: 401 });
    const authErr = await invokeExpectError(page, 'send_chat_message', {
      session_id: session.id,
      prompt: 'Analyze auth failure',
    });
    expect(authErr.code).toBe('AUTH_ERROR');
  });
});
