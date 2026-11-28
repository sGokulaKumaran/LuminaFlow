use chrono::NaiveDate;
use luminaflow_lib::db::DbState;
use luminaflow_lib::todos::{
    add_subtask_impl, compute_pace, create_strategic_goal_impl, create_task_impl,
    delete_strategic_goal_impl, delete_subtask_impl, delete_task_impl,
    get_strategic_goal_analytics_impl, list_projects_impl, list_strategic_checkins_impl,
    list_strategic_goals_impl, list_tasks_impl, log_strategic_checkin_impl, set_task_tags_impl,
    toggle_subtask_impl, update_strategic_goal_impl, update_task_impl, CreateStrategicGoalInput,
    CreateTaskInput, UpdateStrategicGoalInput, UpdateTaskInput,
};

#[test]
fn tactical_task_crud_smart_views_subtasks_and_tags() {
    let db = DbState::open_in_memory().unwrap();
    let conn = db.conn().unwrap();

    // Create inbox task and project task
    let inbox_task = create_task_impl(
        &conn,
        CreateTaskInput {
            title: "Buy groceries".into(),
            priority: Some(2),
            tags: Some(vec!["home".into(), "errands".into()]),
            ..Default::default()
        },
    )
    .unwrap();
    assert!(inbox_task.is_inbox);
    assert_eq!(inbox_task.tags, vec!["errands", "home"]);

    let proj_task = create_task_impl(
        &conn,
        CreateTaskInput {
            title: "Ship T-001".into(),
            priority: Some(1),
            project_name: Some("LuminaFlow".into()),
            due_at: Some("2020-01-01T17:00:00Z".into()),
            ..Default::default()
        },
    )
    .unwrap();
    assert!(!proj_task.is_inbox);

    // Smart views
    let inbox = list_tasks_impl(&conn, Some("inbox"), None, false).unwrap();
    assert_eq!(inbox.len(), 1);
    assert_eq!(inbox[0].id, inbox_task.id);

    let today = list_tasks_impl(&conn, Some("today"), None, false).unwrap();
    assert_eq!(today.len(), 1);
    assert_eq!(today[0].id, proj_task.id);

    let projects = list_projects_impl(&conn).unwrap();
    assert_eq!(projects.len(), 1);
    assert_eq!(projects[0].name, "LuminaFlow");
    assert_eq!(projects[0].active_count, 1);

    // Subtasks
    let sub = add_subtask_impl(&conn, &proj_task.id, "Write integration tests").unwrap();
    assert!(!sub.is_completed);
    let toggled = toggle_subtask_impl(&conn, &sub.id, true).unwrap();
    assert!(toggled.is_completed);
    delete_subtask_impl(&conn, &sub.id).unwrap();

    // Update tags
    let updated_tags = set_task_tags_impl(&conn, &inbox_task.id, vec!["urgent".into()]).unwrap();
    assert_eq!(updated_tags, vec!["urgent"]);

    delete_task_impl(&conn, &inbox_task.id).unwrap();
    assert!(list_tasks_impl(&conn, Some("inbox"), None, true)
        .unwrap()
        .is_empty());
}

#[test]
fn strategic_goal_auto_checkin_on_linked_task_completion_and_revert() {
    let db = DbState::open_in_memory().unwrap();
    let conn = db.conn().unwrap();

    let goal = create_strategic_goal_impl(
        &conn,
        CreateStrategicGoalInput {
            title: "Finish 3 LeetCode problems/week".into(),
            cadence: "weekly".into(),
            target_count: 3,
            unit: Some("problems".into()),
            ..Default::default()
        },
    )
    .unwrap();
    assert_eq!(goal.current_period_count, 0);

    let task = create_task_impl(
        &conn,
        CreateTaskInput {
            title: "Solve LeetCode #42".into(),
            strategic_goal_id: Some(goal.id.clone()),
            ..Default::default()
        },
    )
    .unwrap();

    // Mark task done -> auto +1 check-in
    let done_task = update_task_impl(
        &conn,
        &task.id,
        UpdateTaskInput {
            status: Some("done".into()),
            ..Default::default()
        },
    )
    .unwrap();
    assert!(done_task.completed_at.is_some());

    let checkins = list_strategic_checkins_impl(&conn, &goal.id, 10).unwrap();
    assert_eq!(checkins.len(), 1);
    assert_eq!(checkins[0].source, "task_auto");
    assert_eq!(checkins[0].delta, 1);

    let goals = list_strategic_goals_impl(&conn, false).unwrap();
    assert_eq!(goals[0].current_period_count, 1);

    // Unmark task -> reverts auto check-in
    let reopened = update_task_impl(
        &conn,
        &task.id,
        UpdateTaskInput {
            status: Some("todo".into()),
            ..Default::default()
        },
    )
    .unwrap();
    assert!(reopened.completed_at.is_none());
    assert!(list_strategic_checkins_impl(&conn, &goal.id, 10)
        .unwrap()
        .is_empty());
}

#[test]
fn strategic_analytics_and_pace_calculation() {
    let db = DbState::open_in_memory().unwrap();
    let conn = db.conn().unwrap();

    let goal = create_strategic_goal_impl(
        &conn,
        CreateStrategicGoalInput {
            title: "Read 4 chapters/month".into(),
            cadence: "monthly".into(),
            target_count: 4,
            ..Default::default()
        },
    )
    .unwrap();

    // Update goal target
    let updated = update_strategic_goal_impl(
        &conn,
        &goal.id,
        UpdateStrategicGoalInput {
            target_count: Some(5),
            ..Default::default()
        },
    )
    .unwrap();
    assert_eq!(updated.target_count, 5);

    // Log manual check-ins in November 2026
    log_strategic_checkin_impl(
        &conn,
        &goal.id,
        2,
        Some("Chapters 1-2".into()),
        Some("2026-11-10T10:00:00Z".into()),
    )
    .unwrap();
    log_strategic_checkin_impl(
        &conn,
        &goal.id,
        2,
        Some("Chapters 3-4".into()),
        Some("2026-11-12T10:00:00Z".into()),
    )
    .unwrap();

    let today = NaiveDate::from_ymd_opt(2026, 11, 15).unwrap();
    let analytics = get_strategic_goal_analytics_impl(&conn, &goal.id, 6, 30, today).unwrap();
    assert_eq!(analytics.current_period_count, 4);
    assert_eq!(analytics.pace_status, "ahead");
    assert_eq!(analytics.periods.len(), 6);
    assert_eq!(analytics.periods.last().unwrap().actual, 4);
    assert_eq!(analytics.heatmap.len(), 30);

    // Direct pace boundary checks
    let start = NaiveDate::from_ymd_opt(2026, 11, 2).unwrap();
    let end = NaiveDate::from_ymd_opt(2026, 11, 9).unwrap();
    let mid = NaiveDate::from_ymd_opt(2026, 11, 5).unwrap(); // 4/7 days -> expected ~2.29 for target 4
    assert_eq!(compute_pace(4, 4, start, end, mid).1, "ahead");
    assert_eq!(compute_pace(2, 4, start, end, mid).1, "on_track");
    assert_eq!(compute_pace(0, 4, start, end, mid).1, "behind");
}

#[test]
fn review_regression_done_goal_swap_inbox_sync_and_smart_views() {
    let db = DbState::open_in_memory().expect("in-memory db");
    let conn = db.conn().expect("db conn");

    let g1 = create_strategic_goal_impl(
        &conn,
        CreateStrategicGoalInput {
            title: "Goal A".into(),
            cadence: "weekly".into(),
            target_count: 3,
            ..Default::default()
        },
    )
    .expect("create g1");
    let g2 = create_strategic_goal_impl(
        &conn,
        CreateStrategicGoalInput {
            title: "Goal B".into(),
            cadence: "weekly".into(),
            target_count: 3,
            ..Default::default()
        },
    )
    .expect("create g2");

    // Create task already done linked to g1 with custom sort_order and non-UTC offset due_at
    let task = create_task_impl(
        &conn,
        CreateTaskInput {
            title: "Done task".into(),
            status: Some("done".into()),
            strategic_goal_id: Some(g1.id.clone()),
            due_at: Some("2026-12-01T17:00:00+05:30".into()),
            sort_order: Some(42),
            ..Default::default()
        },
    )
    .expect("create done task");
    assert_eq!(task.sort_order, 42);
    assert_eq!(task.due_at.as_deref(), Some("2026-12-01T11:30:00Z"));
    assert_eq!(list_strategic_checkins_impl(&conn, &g1.id, 10).expect("c1").len(), 1);

    // Swap strategic_goal_id while task stays done -> moves auto check-in from g1 to g2
    let moved = update_task_impl(
        &conn,
        &task.id,
        UpdateTaskInput {
            strategic_goal_id: Some(Some(g2.id.clone())),
            project_name: Some(Some("Work".into())),
            ..Default::default()
        },
    )
    .expect("swap goal and assign project");
    assert!(!moved.is_inbox, "assigning project_name should auto-clear is_inbox");
    assert!(list_strategic_checkins_impl(&conn, &g1.id, 10).expect("g1 cleared").is_empty());
    assert_eq!(list_strategic_checkins_impl(&conn, &g2.id, 10).expect("g2 incremented").len(), 1);

    // Smart views: upcoming, project, all
    assert_eq!(list_tasks_impl(&conn, Some("upcoming"), None, true).expect("upcoming").len(), 1);
    assert_eq!(list_tasks_impl(&conn, Some("project"), Some("Work"), true).expect("project").len(), 1);
    assert_eq!(list_tasks_impl(&conn, Some("all"), None, true).expect("all").len(), 1);

    // Delete strategic goal
    delete_strategic_goal_impl(&conn, &g1.id).expect("delete g1");
    assert_eq!(list_strategic_goals_impl(&conn, true).expect("remaining goals").len(), 1);

    // Verify JSON `null` deserializes as `Some(None)` (clear) while omitted fields stay `None` (no-op)
    let clear_input: UpdateTaskInput = serde_json::from_str(
        r#"{"project_name": null, "due_at": null, "strategic_goal_id": null}"#,
    )
    .expect("deserialize double option nulls");
    assert_eq!(clear_input.project_name, Some(None));
    assert_eq!(clear_input.due_at, Some(None));
    assert_eq!(clear_input.reminder_at, None);
    assert_eq!(clear_input.strategic_goal_id, Some(None));

    let cleared = update_task_impl(&conn, &task.id, clear_input).expect("clear fields via json null");
    assert!(cleared.project_name.is_none());
    assert!(cleared.is_inbox, "clearing project_name should restore is_inbox");
    assert!(cleared.due_at.is_none());
    assert!(cleared.strategic_goal_id.is_none());
    assert!(list_strategic_checkins_impl(&conn, &g2.id, 10).expect("g2 cleared").is_empty());
}
