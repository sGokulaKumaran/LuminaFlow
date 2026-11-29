use chrono::{DateTime, Utc};
use tauri::State;

use crate::db::DbState;
use crate::error::AppError;

use super::strategic::{
    create_strategic_goal_impl, delete_strategic_goal_impl, get_strategic_goal_analytics_impl,
    list_strategic_checkins_impl, list_strategic_goals_impl, log_strategic_checkin_impl,
    update_strategic_goal_impl,
};
use super::tasks::{
    add_subtask_impl, create_task_impl, delete_subtask_impl, delete_task_impl,
    empty_task_trash_impl, list_projects_impl, list_tasks_impl, permanent_delete_task_impl,
    restore_task_impl, set_task_tags_impl, toggle_subtask_impl, update_task_impl,
};
use super::types::{
    CreateStrategicGoalInput, CreateTaskInput, ProjectSummaryDto, StrategicCheckinDto,
    StrategicGoalAnalyticsDto, StrategicGoalDto, SubtaskDto, TaskDto, UpdateStrategicGoalInput,
    UpdateTaskInput,
};

#[tauri::command(rename_all = "snake_case")]
pub fn list_tasks(
    state: State<'_, DbState>,
    view: Option<String>,
    project_name: Option<String>,
    include_completed: Option<bool>,
) -> Result<Vec<TaskDto>, AppError> {
    let conn = state.conn()?;
    list_tasks_impl(
        &conn,
        view.as_deref(),
        project_name.as_deref(),
        include_completed.unwrap_or(true),
    )
}

#[tauri::command(rename_all = "snake_case")]
pub fn create_task(state: State<'_, DbState>, input: CreateTaskInput) -> Result<TaskDto, AppError> {
    let conn = state.conn()?;
    create_task_impl(&conn, input)
}

#[tauri::command(rename_all = "snake_case")]
pub fn update_task(
    state: State<'_, DbState>,
    id: String,
    input: UpdateTaskInput,
) -> Result<TaskDto, AppError> {
    let conn = state.conn()?;
    update_task_impl(&conn, &id, input)
}

#[tauri::command(rename_all = "snake_case")]
pub fn delete_task(state: State<'_, DbState>, id: String) -> Result<(), AppError> {
    let conn = state.conn()?;
    delete_task_impl(&conn, &id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn restore_task(state: State<'_, DbState>, id: String) -> Result<TaskDto, AppError> {
    let conn = state.conn()?;
    restore_task_impl(&conn, &id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn permanent_delete_task(state: State<'_, DbState>, id: String) -> Result<(), AppError> {
    let conn = state.conn()?;
    permanent_delete_task_impl(&conn, &id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn empty_task_trash(state: State<'_, DbState>) -> Result<(), AppError> {
    let conn = state.conn()?;
    empty_task_trash_impl(&conn)
}

#[tauri::command(rename_all = "snake_case")]
pub fn list_projects(state: State<'_, DbState>) -> Result<Vec<ProjectSummaryDto>, AppError> {
    let conn = state.conn()?;
    list_projects_impl(&conn)
}

#[tauri::command(rename_all = "snake_case")]
pub fn add_subtask(
    state: State<'_, DbState>,
    task_id: String,
    title: String,
) -> Result<SubtaskDto, AppError> {
    let conn = state.conn()?;
    add_subtask_impl(&conn, &task_id, &title)
}

#[tauri::command(rename_all = "snake_case")]
pub fn toggle_subtask(
    state: State<'_, DbState>,
    subtask_id: String,
    is_completed: bool,
) -> Result<SubtaskDto, AppError> {
    let conn = state.conn()?;
    toggle_subtask_impl(&conn, &subtask_id, is_completed)
}

#[tauri::command(rename_all = "snake_case")]
pub fn delete_subtask(state: State<'_, DbState>, subtask_id: String) -> Result<(), AppError> {
    let conn = state.conn()?;
    delete_subtask_impl(&conn, &subtask_id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn set_task_tags(
    state: State<'_, DbState>,
    task_id: String,
    tag_names: Vec<String>,
) -> Result<Vec<String>, AppError> {
    let conn = state.conn()?;
    set_task_tags_impl(&conn, &task_id, tag_names)
}

#[tauri::command(rename_all = "snake_case")]
pub fn list_strategic_goals(
    state: State<'_, DbState>,
    include_archived: Option<bool>,
) -> Result<Vec<StrategicGoalDto>, AppError> {
    let conn = state.conn()?;
    list_strategic_goals_impl(&conn, include_archived.unwrap_or(false))
}

#[tauri::command(rename_all = "snake_case")]
pub fn create_strategic_goal(
    state: State<'_, DbState>,
    input: CreateStrategicGoalInput,
) -> Result<StrategicGoalDto, AppError> {
    let conn = state.conn()?;
    create_strategic_goal_impl(&conn, input)
}

#[tauri::command(rename_all = "snake_case")]
pub fn update_strategic_goal(
    state: State<'_, DbState>,
    id: String,
    input: UpdateStrategicGoalInput,
) -> Result<StrategicGoalDto, AppError> {
    let conn = state.conn()?;
    update_strategic_goal_impl(&conn, &id, input)
}

#[tauri::command(rename_all = "snake_case")]
pub fn delete_strategic_goal(state: State<'_, DbState>, id: String) -> Result<(), AppError> {
    let conn = state.conn()?;
    delete_strategic_goal_impl(&conn, &id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn log_strategic_checkin(
    state: State<'_, DbState>,
    goal_id: String,
    delta: Option<i64>,
    note: Option<String>,
    checked_in_at: Option<String>,
) -> Result<StrategicCheckinDto, AppError> {
    let conn = state.conn()?;
    log_strategic_checkin_impl(&conn, &goal_id, delta.unwrap_or(1), note, checked_in_at)
}

#[tauri::command(rename_all = "snake_case")]
pub fn list_strategic_checkins(
    state: State<'_, DbState>,
    goal_id: String,
    limit: Option<u32>,
) -> Result<Vec<StrategicCheckinDto>, AppError> {
    let conn = state.conn()?;
    list_strategic_checkins_impl(&conn, &goal_id, limit.unwrap_or(50))
}

#[tauri::command(rename_all = "snake_case")]
pub fn get_strategic_goal_analytics(
    state: State<'_, DbState>,
    goal_id: String,
    periods_count: Option<u32>,
    heatmap_days: Option<u32>,
) -> Result<StrategicGoalAnalyticsDto, AppError> {
    let conn = state.conn()?;
    let today: DateTime<Utc> = Utc::now();
    get_strategic_goal_analytics_impl(
        &conn,
        &goal_id,
        periods_count.unwrap_or(6),
        heatmap_days.unwrap_or(84),
        today.date_naive(),
    )
}
