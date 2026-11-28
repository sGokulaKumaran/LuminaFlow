import type { Page } from '@playwright/test';
import { expect, test, type IpcBridgeHelper } from '../harness/fixtures.ts';
import type {
  AiStreamEvent,
  AppError,
  AppSettingsDto,
  ChatMessageDto,
  ChatSessionDto,
  DownloadProgressEvent,
  ExportResultDto,
  GoalAnalyticsDto,
  InlineAiResultDto,
  LlamaServerStatusDto,
  LocalModelDto,
  NotebookDto,
  NoteSearchResultDto,
  PageDetailDto,
  ProviderKeyStatusDto,
  SectionDto,
  StrategicGoalWithAnalyticsDto,
  SubtaskDto,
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

test.describe('Tier 4: Real-World Application Workflows [T4-SCEN]', () => {
  test('[T4-SCEN-01] Daily Engineering Sprint Planning (Notes spec -> Extract To-Dos -> Triage -> Goal check-in)', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset({
      clock: '2026-05-04T09:00:00Z',
      api_keys: { gemini: 'gem-sprint-key' },
    });

    await createNotebookInUi(page, 'Engineering');
    const notebooks = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
    const engNb = notebooks.find((n) => n.title === 'Engineering')!;
    const sec = await ipcBridge.invoke<SectionDto>('create_section', {
      notebook_id: engNb.id,
      title: 'Sprint 12',
    });
    const specPage = await ipcBridge.invoke<PageDetailDto>('create_page', {
      section_id: sec.id,
      title: 'Auth Migration Spec',
      plain_text: '- Implement token refresh\n- Add integration tests',
    });

    const sprintGoal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        title: 'Ship Sprint 12 Milestones',
        cadence: 'weekly',
        target_count: 4,
        unit: 'tasks',
      },
    );

    const { result: inlineRes, events } = await invokeWithChannel<
      InlineAiResultDto,
      AiStreamEvent
    >(page, 'run_inline_ai_action', {
      action: 'extract_todos',
      text: '- Implement token refresh\n- Add integration tests',
      page_id: specPage.id,
    });
    expect(events.some((e) => e.type === 'route_selected')).toBe(true);
    expect(events.some((e) => e.type === 'done')).toBe(true);
    expect(inlineRes.created_tasks).toHaveLength(2);

    const inboxInitial = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'inbox',
    });
    expect(inboxInitial).toHaveLength(2);

    const refreshTask = inboxInitial.find(
      (t) => t.title === 'Implement token refresh',
    )!;
    const integrationTask = inboxInitial.find(
      (t) => t.title === 'Add integration tests',
    )!;

    await ipcBridge.invoke('update_task', {
      id: refreshTask.id,
      priority: 1,
      project_name: 'Auth',
      due_at: '2026-05-04T17:00:00Z',
      status: 'in_progress',
      strategic_goal_id: sprintGoal.id,
    });
    await ipcBridge.invoke('update_task', {
      id: integrationTask.id,
      strategic_goal_id: sprintGoal.id,
    });

    const todayList = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'today',
    });
    expect(todayList.map((t) => t.title)).toEqual(['Implement token refresh']);
    const projectList = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'projects',
    });
    expect(projectList.map((t) => t.title)).toEqual(['Implement token refresh']);
    const inboxRemaining = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'inbox',
    });
    expect(inboxRemaining.map((t) => t.title)).toEqual([
      'Add integration tests',
    ]);

    await reloadAndWait(page);
    await lumina.navigate('todo');
    await page
      .locator(`.complete-task-btn[data-task-id="${refreshTask.id}"]`)
      .click();
    await expect(
      page.locator(`.complete-task-btn[data-task-id="${refreshTask.id}"]`),
    ).toHaveText('Reopen');

    const afterManualCheckin =
      await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
        'add_strategic_checkin',
        {
          goal_id: sprintGoal.id,
          delta: 1,
          note: 'Design review completed',
        },
      );
    expect(afterManualCheckin.analytics.pace.actual).toBe(2);
    expect(afterManualCheckin.analytics.pace.target).toBe(4);
    const currentPoint =
      afterManualCheckin.analytics.period_series[
        afterManualCheckin.analytics.period_series.length - 1
      ];
    expect(currentPoint.actual).toBe(2);
    expect(currentPoint.target).toBe(4);
    expect(currentPoint.completion_pct).toBe(50);
  });

  test('[T4-SCEN-02] LeetCode Strategic Tracking Loop (Weekly goal -> linked tasks -> +1 -> uncomplete reversal -> Heatmap & Pace)', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset({
      clock: '2026-05-06T12:00:00Z',
    });

    const goal = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto>(
      'create_strategic_goal',
      {
        title: 'Finish 3 LeetCode problems/week',
        cadence: 'weekly',
        target_count: 3,
        unit: 'problems',
      },
    );
    const twoSum = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Two Sum',
        strategic_goal_id: goal.id,
        due_at: '2026-05-06T18:00:00Z',
      },
    });
    const lruCache = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'LRU Cache',
        strategic_goal_id: goal.id,
        due_at: '2026-05-06T18:00:00Z',
      },
    });

    await reloadAndWait(page);
    await lumina.navigate('todo');

    await page
      .locator(`.complete-task-btn[data-task-id="${twoSum.id}"]`)
      .click();
    await page
      .locator(`.complete-task-btn[data-task-id="${lruCache.id}"]`)
      .click();

    const analyticsDone = await ipcBridge.invoke<GoalAnalyticsDto>(
      'get_goal_analytics',
      { goal_id: goal.id, periods: 4, heatmap_weeks: 4 },
    );
    expect(analyticsDone.pace.actual).toBe(2);
    expect(analyticsDone.pace.expected).toBeCloseTo(1.07, 2);
    expect(analyticsDone.pace.status).toBe('Ahead');
    const todayDone =
      analyticsDone.heatmap[analyticsDone.heatmap.length - 1];
    expect(todayDone.date).toBe('2026-05-06');
    expect(todayDone.count).toBe(2);
    expect(todayDone.level).toBe(4);

    // Uncomplete LRU Cache via UI
    await page
      .locator(`.complete-task-btn[data-task-id="${lruCache.id}"]`)
      .click();
    await expect(
      page.locator(`.complete-task-btn[data-task-id="${lruCache.id}"]`),
    ).toHaveText('Complete');

    await reloadAndWait(page);
    await lumina.navigate('todo');
    await expect(page.getByTestId('workspace-todo')).toContainText(
      'Two Sum (done)',
    );
    await expect(page.getByTestId('workspace-todo')).toContainText(
      'LRU Cache (todo)',
    );

    const allTasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
      include_completed: true,
    });
    const reopened = allTasks.find((t) => t.id === lruCache.id)!;
    expect(reopened.status).toBe('todo');
    expect(reopened.completed_at).toBeNull();

    const analyticsReverted = await ipcBridge.invoke<GoalAnalyticsDto>(
      'get_goal_analytics',
      { goal_id: goal.id, periods: 4, heatmap_weeks: 4 },
    );
    expect(analyticsReverted.pace.actual).toBe(1);
    expect(
      analyticsReverted.heatmap[analyticsReverted.heatmap.length - 1].count,
    ).toBe(1);
  });

  test('[T4-SCEN-03] Local-Only Private Note Refactoring (Enable Only Local Models -> Rewrite & Summarize -> FTS5)', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset({
      api_keys: { gemini: 'gem-bypassed-key' },
    });
    await ipcBridge.registerVirtualFile(
      'C:\\models\\llama3-private.gguf',
      [0x47, 0x47, 0x55, 0x46, 3, 0, 0, 0],
    );

    await invokeWithChannel<LlamaServerStatusDto, DownloadProgressEvent>(
      page,
      'provision_llama_server',
      { variant: 'cpu' },
    );
    await ipcBridge.invoke<LocalModelDto>('import_local_model', {
      file_path: 'C:\\models\\llama3-private.gguf',
      family: 'llama',
      capability_tag: 'fast',
    });
    await ipcBridge.invoke('start_llama_server');

    await lumina.navigate('settings');
    await page.getByTestId('toggle-enable-only-local-models').check();
    await expect(
      page.getByTestId('toggle-enable-only-local-models'),
    ).toBeChecked();

    await lumina.navigate('notes');
    await createNotebookInUi(page, 'Confidential');
    const nbs = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
    const confNb = nbs.find((n) => n.title === 'Confidential')!;
    const sec = await ipcBridge.invoke<SectionDto>('create_section', {
      notebook_id: confNb.id,
      title: 'Security',
    });
    const draftPage = await ipcBridge.invoke<PageDetailDto>('create_page', {
      section_id: sec.id,
      title: 'Private Architecture Draft',
      plain_text: 'Raw draft notes on local encryption vault',
    });

    const rewrite = await invokeWithChannel<InlineAiResultDto, AiStreamEvent>(
      page,
      'run_inline_ai_action',
      {
        action: 'rewrite',
        text: 'Raw draft notes on local encryption vault',
        page_id: draftPage.id,
      },
    );
    expect(rewrite.result.provider).toBe('llama_server');
    expect(rewrite.result.is_local).toBe(true);

    const summarize = await invokeWithChannel<InlineAiResultDto, AiStreamEvent>(
      page,
      'run_inline_ai_action',
      {
        action: 'summarize',
        text: rewrite.result.output_text,
        page_id: draftPage.id,
      },
    );
    expect(summarize.result.provider).toBe('llama_server');
    expect(summarize.result.is_local).toBe(true);

    const updatedContent = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: rewrite.result.output_text }],
        },
        {
          type: 'callout',
          attrs: { variant: 'info' },
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: summarize.result.output_text }],
            },
          ],
        },
      ],
    };
    await ipcBridge.invoke('update_page', {
      id: draftPage.id,
      content_json: JSON.stringify(updatedContent),
    });
    await ipcBridge.invoke('set_page_tags', {
      page_id: draftPage.id,
      tags: ['vault'],
    });

    const hits = await ipcBridge.invoke<NoteSearchResultDto[]>('search_notes', {
      query: 'Rewritten encryption',
      tag: 'vault',
    });
    expect(hits).toHaveLength(1);
    expect(hits[0].title).toBe('Private Architecture Draft');
    expect(hits[0].tags).toEqual(['vault']);
    expect(hits[0].snippet).toContain('[Rewritten]');
  });

  test('[T4-SCEN-04] Offline-to-Cloud Circuit Breaker Recovery (429 -> hybrid local fallback -> HalfOpen recovery)', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset({
      clock: '2026-05-04T10:00:00Z',
      api_keys: { gemini: 'gem-key' },
      local_models: [
        {
          id: 'model-hybrid-1',
          name: 'mistral-7b-hybrid',
          family: 'mistral',
          file_path: 'C:\\models\\mistral-7b-hybrid.gguf',
          size_bytes: 4096,
          capability_tag: 'reasoning',
          ctx_size: 8192,
          gpu_layers: 99,
          is_active: true,
          created_at: '2026-05-04T09:00:00Z',
        },
      ],
      llama_server: {
        binary_installed: true,
        binary_path: '%APPDATA%\\LuminaFlow\\bin\\llama-server.exe',
        running: true,
        port: 11435,
        active_model_id: 'model-hybrid-1',
      },
    });

    await lumina.navigate('chat');
    await page.getByTestId('toggle-enable-local-models').check();

    await ipcBridge.injectFault('gemini', { kind: 'http_error', status: 429 });
    await page
      .getByTestId('chat-input')
      .fill('Compare architectural tradeoffs for local-first sync');
    await page.getByTestId('chat-send').click();

    await expect(page.getByTestId('chat-route-badge')).toContainText(
      'llama_server',
    );
    expect(await lumina.getLogoState()).toBe('idle');
    expect(await ipcBridge.getCircuitBreakerState('gemini')).toMatchObject({
      state: 'Open',
      cooldown_secs: 15,
    });

    await ipcBridge.setClock('2026-05-04T10:00:15Z');
    expect((await ipcBridge.getCircuitBreakerState('gemini')).state).toBe(
      'HalfOpen',
    );

    await ipcBridge.queueToolCall('create_note', {
      title: 'Sync Recovery Note',
      markdown_body: 'Recovered to Gemini',
    });
    await page
      .getByTestId('chat-input')
      .fill('Compare recovery plan and document outcome');
    await page.getByTestId('chat-send').click();

    await expect(page.getByTestId('chat-route-badge')).toContainText('gemini');
    expect((await ipcBridge.getCircuitBreakerState('gemini')).state).toBe(
      'Closed',
    );

    const recoveredNotes = await ipcBridge.invoke<NoteSearchResultDto[]>(
      'search_notes',
      { query: 'Recovered' },
    );
    expect(recoveredNotes.map((n) => n.title)).toContain('Sync Recovery Note');
  });

  test('[T4-SCEN-05] Full Workspace Backup, JSON/Markdown Export & FTS5 Discovery (Ctrl+K + tag filter + export)', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset();

    const workNb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
      title: 'Work',
    });
    const personalNb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
      title: 'Personal',
    });

    const archSec = await ipcBridge.invoke<SectionDto>('create_section', {
      notebook_id: workNb.id,
      title: 'Architecture',
    });
    const opsSec = await ipcBridge.invoke<SectionDto>('create_section', {
      notebook_id: workNb.id,
      title: 'Operations',
    });
    const persSec = await ipcBridge.invoke<SectionDto>('create_section', {
      notebook_id: personalNb.id,
      title: 'Journal',
    });

    const richDoc = {
      type: 'doc',
      content: [
        {
          type: 'callout',
          attrs: { variant: 'tip' },
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Use WAL mode for architecture' }],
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
                  content: [{ type: 'text', text: 'Verify schema backup' }],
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
                      content: [{ type: 'text', text: 'Layer' }],
                    },
                  ],
                },
                {
                  type: 'tableHeader',
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'Owner' }],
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
                      content: [{ type: 'text', text: 'SQLite' }],
                    },
                  ],
                },
                {
                  type: 'tableCell',
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'Core' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          type: 'codeBlock',
          attrs: { language: 'sql' },
          content: [{ type: 'text', text: 'PRAGMA journal_mode = WAL;' }],
        },
      ],
    };

    const parentPage = await ipcBridge.invoke<PageDetailDto>('create_page', {
      section_id: archSec.id,
      title: 'Q2 System Architecture',
      content_json: JSON.stringify(richDoc),
    });
    const childPage = await ipcBridge.invoke<PageDetailDto>('create_page', {
      section_id: archSec.id,
      parent_page_id: parentPage.id,
      title: 'Storage Subpage',
      plain_text: 'FTS5 architecture details',
    });
    const opsPage = await ipcBridge.invoke<PageDetailDto>('create_page', {
      section_id: opsSec.id,
      title: 'Runbook Q2',
      plain_text: 'Weekly backup architecture checklist',
    });
    const persPage = await ipcBridge.invoke<PageDetailDto>('create_page', {
      section_id: persSec.id,
      title: 'Weekend Notes',
      plain_text: 'Unrelated architecture reading',
    });

    await ipcBridge.invoke('set_page_tags', {
      page_id: parentPage.id,
      tags: ['q2-plan', 'architecture'],
    });
    await ipcBridge.invoke('set_page_tags', {
      page_id: childPage.id,
      tags: ['architecture'],
    });
    await ipcBridge.invoke('set_page_tags', {
      page_id: opsPage.id,
      tags: ['q2-plan'],
    });
    await ipcBridge.invoke('set_page_tags', {
      page_id: persPage.id,
      tags: ['personal'],
    });

    await lumina.toggleCommandPalette();
    await expect(page.getByTestId('command-palette')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('command-palette')).toBeHidden();

    const archHits = await ipcBridge.invoke<NoteSearchResultDto[]>(
      'search_notes',
      { query: 'architecture', tag: 'architecture' },
    );
    expect(archHits).toHaveLength(2);
    expect(archHits.map((h) => h.title).sort()).toEqual([
      'Q2 System Architecture',
      'Storage Subpage',
    ]);

    const mdBackup = await ipcBridge.invoke<ExportResultDto>('export_notes', {
      scope: 'notebook',
      id: workNb.id,
      format: 'markdown',
    });
    expect(mdBackup.content).toContain('# Notebook: Work');
    expect(mdBackup.content).toContain('## Architecture');
    expect(mdBackup.content).toContain('## Operations');
    expect(mdBackup.content).toContain('> [!TIP]');
    expect(mdBackup.content).toContain('- [x] Verify schema backup');
    expect(mdBackup.content).toContain('| Layer | Owner |');
    expect(mdBackup.content).toContain('Storage Subpage');

    const jsonBackup = await ipcBridge.invoke<ExportResultDto>('export_notes', {
      scope: 'notebook',
      id: workNb.id,
      format: 'json',
    });
    const parsed = JSON.parse(jsonBackup.content) as {
      scope: string;
      notebook: NotebookDto;
      sections: Array<SectionDto & { pages: PageDetailDto[] }>;
    };
    expect(parsed.scope).toBe('notebook');
    expect(parsed.notebook.title).toBe('Work');
    expect(parsed.sections).toHaveLength(2);
    expect(parsed.sections[0].pages.map((p) => p.title)).toEqual([
      'Q2 System Architecture',
      'Storage Subpage',
    ]);
  });

  test('[T4-SCEN-06] Tray Quick-Capture & Quiet Hours Reminder Lifecycle (tray://quick-add-task -> reminder_at + Quiet Hours)', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset({
      clock: '2026-05-04T22:15:00Z',
    });

    await ipcBridge.emitTrayQuickAdd();
    await expect(page.getByTestId('quick-add-modal')).toBeVisible();
    await page.getByTestId('quick-add-input').fill('Submit tax docs');
    await page.getByTestId('quick-add-submit').click();
    await expect(page.getByTestId('quick-add-modal')).toBeHidden();

    const tasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'inbox',
    });
    const taxTask = tasks.find((t) => t.title === 'Submit tax docs')!;
    expect(taxTask).toBeTruthy();

    await ipcBridge.invoke('update_task', {
      id: taxTask.id,
      reminder_at: '2026-05-04T22:10:00Z',
      due_at: '2026-05-05T08:10:00Z',
      priority: 1,
    });

    const tick1 = await ipcBridge.runSchedulerTick();
    expect(tick1).toHaveLength(1);
    expect(tick1[0].category).toBe('reminder');
    expect(tick1[0].suppressed).toBe(true);

    await ipcBridge.setClock('2026-05-05T08:00:00Z');
    const tick2 = await ipcBridge.runSchedulerTick();
    expect(tick2).toHaveLength(1);
    expect(tick2[0].category).toBe('due_soon');
    expect(tick2[0].suppressed).toBe(false);

    await ipcBridge.setClock('2026-05-05T08:02:00Z');
    const tick3 = await ipcBridge.runSchedulerTick();
    expect(tick3).toHaveLength(0);

    await lumina.navigate('todo');
    await expect(page.getByTestId('workspace-todo')).toContainText(
      'Submit tax docs',
    );
  });

  test('[T4-SCEN-07] Ctrl+J Slide-Over Context-Aware Agentic Assistant (Notes context -> create_task + append_to_note + complete_task)', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset({
      api_keys: { gemini: 'gem-key' },
    });

    const nb = await ipcBridge.invoke<NotebookDto>('create_notebook', {
      title: 'Releases',
    });
    const sec = await ipcBridge.invoke<SectionDto>('create_section', {
      notebook_id: nb.id,
      title: 'Checklists',
    });
    const checklistPage = await ipcBridge.invoke<PageDetailDto>('create_page', {
      section_id: sec.id,
      title: 'Release Checklist',
      plain_text: 'v1.0 readiness',
    });

    await lumina.toggleAiSlideOver();
    await expect(page.getByTestId('ai-slide-over')).toBeVisible();
    await expect(page.getByTestId('workspace-notes')).toBeVisible();

    const session = await ipcBridge.invoke<ChatSessionDto>(
      'create_chat_session',
      {
        title: 'Release Sidekick',
        context_type: 'note',
        context_id: checklistPage.id,
      },
    );
    expect(session.context_type).toBe('note');
    expect(session.context_id).toBe(checklistPage.id);

    await ipcBridge.queueToolCall('create_task', {
      title: 'Tag v1.0 release',
      priority: 1,
    });
    await ipcBridge.queueToolCall('append_to_note', {
      page_id: checklistPage.id,
      markdown_body: '- Tagged v1.0 release',
    });
    await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      {
        session_id: session.id,
        prompt: 'Create release tag task and log it on the checklist',
        context_payload: checklistPage.plain_text,
      },
    );

    const createdTasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
    });
    const tagTask = createdTasks.find((t) => t.title === 'Tag v1.0 release')!;
    expect(tagTask).toBeTruthy();

    await ipcBridge.queueToolCall('complete_task', {
      task_id: tagTask.id,
      completed: true,
    });
    await invokeWithChannel<ChatMessageDto, AiStreamEvent>(
      page,
      'send_chat_message',
      {
        session_id: session.id,
        prompt: 'Mark the release task complete',
      },
    );

    await page.keyboard.press('Escape');
    await expect(page.getByTestId('ai-slide-over')).toBeHidden();

    const updatedPage = await ipcBridge.invoke<PageDetailDto>('get_page', {
      id: checklistPage.id,
    });
    expect(updatedPage.plain_text).toContain('- Tagged v1.0 release');
    expect(updatedPage.content_json).toContain('Tagged v1.0 release');

    const completedTasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
      include_completed: true,
    });
    const doneTask = completedTasks.find((t) => t.id === tagTask.id)!;
    expect(doneTask.status).toBe('done');
    expect(doneTask.completed_at).not.toBeNull();
  });

  test('[T4-SCEN-08] Cross-Device Theme & Multi-View Continuity (Dark/Light switch -> Notes/To-Do/Chat/Settings -> reload)', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset();
    await reloadAndWait(page);

    await assertThemeState(page, ipcBridge, 'dark');
    expect(await lumina.getLogoState()).toBe('idle');

    await lumina.toggleTheme();
    await assertThemeState(page, ipcBridge, 'light');

    await createNotebookInUi(page, 'Continuity NB');

    await lumina.navigate('todo');
    await expect(page.getByTestId('workspace-todo')).toBeVisible();
    await createTaskInUi(page, 'Verify light theme');

    await lumina.navigate('chat');
    await expect(page.getByTestId('workspace-chat')).toBeVisible();
    await expect(
      page.getByTestId('workspace-chat').locator('select'),
    ).toHaveCount(0);
    expect(await lumina.getLogoState()).toBe('idle');

    await lumina.navigate('settings');
    await expect(page.getByTestId('workspace-settings')).toBeVisible();

    await reloadAndWait(page);
    await assertThemeState(page, ipcBridge, 'light');

    await expect(page.getByTestId('workspace-notes')).toContainText(
      'Continuity NB',
    );
    await lumina.navigate('todo');
    await expect(page.getByTestId('workspace-todo')).toContainText(
      'Verify light theme',
    );
    await lumina.navigate('chat');
    await expect(
      page.getByTestId('workspace-chat').locator('select'),
    ).toHaveCount(0);
    expect(await lumina.getLogoState()).toBe('idle');
    await lumina.navigate('settings');
    await expect(page.getByTestId('workspace-settings')).toBeVisible();

    await lumina.toggleTheme();
    await assertThemeState(page, ipcBridge, 'dark');
  });

  test('[T4-SCEN-09] Quarterly Study Roadmap with AI create_strategic_goal + Subtasks + Period Progress Chart', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset({
      clock: '2026-05-15T12:00:00Z',
      api_keys: { gemini: 'gem-study-key' },
    });

    await lumina.navigate('chat');
    await ipcBridge.queueToolCall('create_strategic_goal', {
      title: 'Master Rust Async',
      cadence: 'quarterly',
      target_count: 6,
      unit: 'modules',
    });
    await page
      .getByTestId('chat-input')
      .fill('Create my quarterly Rust study roadmap');
    await page.getByTestId('chat-send').click();
    await expect(page.getByTestId('chat-messages')).toContainText(
      'create_strategic_goal',
    );

    const goals = await ipcBridge.invoke<StrategicGoalWithAnalyticsDto[]>(
      'list_strategic_goals',
    );
    expect(goals).toHaveLength(1);
    const rustGoal = goals[0];

    const tokioTask = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Tokio Internals',
        strategic_goal_id: rustGoal.id,
        subtasks: ['Read docs', 'Write mini-executor'],
      },
    });
    const pinTask = await ipcBridge.invoke<TaskDto>('create_task', {
      input: {
        title: 'Pin & Unpin',
        strategic_goal_id: rustGoal.id,
      },
    });

    for (const sub of tokioTask.subtasks) {
      await ipcBridge.invoke<SubtaskDto>('toggle_subtask', {
        id: sub.id,
        is_completed: true,
      });
    }

    await ipcBridge.invoke('complete_task', {
      id: tokioTask.id,
      completed: true,
    });
    await ipcBridge.invoke('complete_task', {
      id: pinTask.id,
      completed: true,
    });
    await ipcBridge.invoke('add_strategic_checkin', {
      goal_id: rustGoal.id,
      delta: 1,
      note: 'Completed futures lab',
    });

    const allTasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
      include_completed: true,
    });
    const tokioReloaded = allTasks.find((t) => t.id === tokioTask.id)!;
    expect(tokioReloaded.subtasks.every((s) => s.is_completed)).toBe(true);

    const analytics = await ipcBridge.invoke<GoalAnalyticsDto>(
      'get_goal_analytics',
      { goal_id: rustGoal.id, periods: 4, heatmap_weeks: 8 },
    );
    const q2Point = analytics.period_series[analytics.period_series.length - 1];
    expect(q2Point.period_label).toBe('2026-Q2');
    expect(q2Point.actual).toBe(3);
    expect(q2Point.target).toBe(6);
    expect(q2Point.completion_pct).toBe(50);

    const todayCell = analytics.heatmap[analytics.heatmap.length - 1];
    expect(todayCell.date).toBe('2026-05-15');
    expect(todayCell.count).toBe(3);
    expect(todayCell.level).toBeGreaterThanOrEqual(1);
  });

  test('[T4-SCEN-10] New User First-Run Onboarding (API key + invalid/valid GGUF + llama-server + first note & task)', async ({
    lumina,
    ipcBridge,
    page,
  }) => {
    await lumina.goto();
    await ipcBridge.reset();

    const initialKeys = await ipcBridge.invoke<ProviderKeyStatusDto[]>(
      'get_provider_key_statuses',
    );
    expect(initialKeys.every((k) => !k.configured)).toBe(true);
    const initialLlama = await ipcBridge.invoke<LlamaServerStatusDto>(
      'get_llama_server_status',
    );
    expect(initialLlama.binary_installed).toBe(false);
    expect(initialLlama.running).toBe(false);

    await ipcBridge.registerVirtualFile(
      'C:\\models\\readme-fake.gguf',
      'not gguf',
    );
    await ipcBridge.registerVirtualFile(
      'C:\\models\\llama-3.2-1b.gguf',
      [0x47, 0x47, 0x55, 0x46, 3, 0, 0, 0, 1, 2],
    );

    const badGgufErr = await invokeExpectError(page, 'import_local_model', {
      file_path: 'C:\\models\\readme-fake.gguf',
    });
    expect(badGgufErr.code).toBe('VALIDATION_ERROR');

    const importedModel = await ipcBridge.invoke<LocalModelDto>(
      'import_local_model',
      {
        file_path: 'C:\\models\\llama-3.2-1b.gguf',
        family: 'llama',
        capability_tag: 'fast',
      },
    );
    expect(importedModel.is_active).toBe(true);

    const { result: provRes, events: dlEvents } = await invokeWithChannel<
      LlamaServerStatusDto,
      DownloadProgressEvent
    >(page, 'provision_llama_server', { variant: 'cpu' });
    expect(provRes.binary_installed).toBe(true);
    expect(dlEvents.map((e) => e.stage)).toEqual([
      'resolving',
      'downloading',
      'extracting',
      'completed',
    ]);

    const startedLlama = await ipcBridge.invoke<LlamaServerStatusDto>(
      'start_llama_server',
    );
    expect(startedLlama.running).toBe(true);

    await ipcBridge.invoke('set_provider_api_key', {
      provider: 'gemini',
      api_key: 'gem-onboard-key',
    });

    // First note via UI + section/page
    await createNotebookInUi(page, 'My First Notebook');
    const nbs = await ipcBridge.invoke<NotebookDto[]>('list_notebooks');
    const sec = await ipcBridge.invoke<SectionDto>('create_section', {
      notebook_id: nbs[0].id,
      title: 'Welcome',
    });
    await ipcBridge.invoke<PageDetailDto>('create_page', {
      section_id: sec.id,
      title: 'Getting Started',
      plain_text: 'Local-first workspace initialized',
    });

    // First task via UI
    await lumina.navigate('todo');
    await createTaskInUi(page, 'First Onboarding Task');

    // Enable local models in Settings UI
    await lumina.navigate('settings');
    await page.getByTestId('toggle-enable-local-models').check();

    // Send onboarding greeting in Chat UI
    await lumina.navigate('chat');
    await page.getByTestId('chat-input').fill('Hello LuminaFlow');
    await page.getByTestId('chat-send').click();
    await expect(page.getByTestId('chat-route-badge')).toContainText(
      'llama_server',
    );

    await reloadAndWait(page);

    const persistedNbs = await ipcBridge.invoke<NotebookDto[]>(
      'list_notebooks',
    );
    expect(persistedNbs.map((n) => n.title)).toContain('My First Notebook');

    const persistedTasks = await ipcBridge.invoke<TaskDto[]>('list_tasks', {
      smart_view: 'all',
    });
    expect(persistedTasks.map((t) => t.title)).toContain(
      'First Onboarding Task',
    );

    const persistedSettings = await ipcBridge.invoke<AppSettingsDto>(
      'get_settings',
    );
    expect(persistedSettings.enable_local_models).toBe(true);

    const persistedLlama = await ipcBridge.invoke<LlamaServerStatusDto>(
      'get_llama_server_status',
    );
    expect(persistedLlama.binary_installed).toBe(true);
    expect(persistedLlama.running).toBe(true);

    const persistedKeys = await ipcBridge.invoke<ProviderKeyStatusDto[]>(
      'get_provider_key_statuses',
    );
    expect(
      persistedKeys.find((k) => k.provider === 'gemini')?.configured,
    ).toBe(true);

    const persistedSessions = await ipcBridge.invoke<ChatSessionDto[]>(
      'list_chat_sessions',
    );
    expect(persistedSessions).toHaveLength(1);
    const persistedMsgs = await ipcBridge.invoke<ChatMessageDto[]>(
      'get_chat_messages',
      { session_id: persistedSessions[0].id },
    );
    expect(persistedMsgs).toHaveLength(2);
  });
});
