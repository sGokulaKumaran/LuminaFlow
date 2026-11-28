use chrono::{DateTime, Datelike, Duration, NaiveDate, TimeZone, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;
use uuid::Uuid;

use crate::db::{now_utc_iso, DbState};
use crate::error::AppError;

// ---------------------------------------------------------------------------
// DTOs & Inputs
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SubtaskDto {
    pub id: String,
    pub task_id: String,
    pub title: String,
    pub is_completed: bool,
    pub sort_order: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TaskDto {
    pub id: String,
    pub title: String,
    pub notes: String,
    pub status: String,
    pub priority: i64,
    pub project_name: Option<String>,
    pub is_inbox: bool,
    pub due_at: Option<String>,
    pub reminder_at: Option<String>,
    pub reminder_sent_at: Option<String>,
    pub due_soon_sent_at: Option<String>,
    pub completed_at: Option<String>,
    pub strategic_goal_id: Option<String>,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
    pub subtasks: Vec<SubtaskDto>,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ProjectSummaryDto {
    pub name: String,
    pub active_count: i64,
    pub total_count: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct CreateTaskInput {
    pub title: String,
    pub notes: Option<String>,
    pub status: Option<String>,
    pub priority: Option<i64>,
    pub project_name: Option<String>,
    pub is_inbox: Option<bool>,
    pub due_at: Option<String>,
    pub reminder_at: Option<String>,
    pub strategic_goal_id: Option<String>,
    pub tags: Option<Vec<String>>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct UpdateTaskInput {
    pub title: Option<String>,
    pub notes: Option<String>,
    pub status: Option<String>,
    pub priority: Option<i64>,
    pub project_name: Option<Option<String>>,
    pub is_inbox: Option<bool>,
    pub due_at: Option<Option<String>>,
    pub reminder_at: Option<Option<String>>,
    pub strategic_goal_id: Option<Option<String>>,
    pub sort_order: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct StrategicGoalDto {
    pub id: String,
    pub title: String,
    pub description: String,
    pub cadence: String,
    pub target_count: i64,
    pub unit: String,
    pub color: String,
    pub digest_per_week: i64,
    pub last_digest_at: Option<String>,
    pub is_archived: bool,
    pub created_at: String,
    pub updated_at: String,
    pub current_period_count: i64,
    pub pace_status: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct CreateStrategicGoalInput {
    pub title: String,
    pub description: Option<String>,
    pub cadence: String,
    pub target_count: i64,
    pub unit: Option<String>,
    pub color: Option<String>,
    pub digest_per_week: Option<i64>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct UpdateStrategicGoalInput {
    pub title: Option<String>,
    pub description: Option<String>,
    pub cadence: Option<String>,
    pub target_count: Option<i64>,
    pub unit: Option<String>,
    pub color: Option<String>,
    pub digest_per_week: Option<i64>,
    pub is_archived: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct StrategicCheckinDto {
    pub id: String,
    pub goal_id: String,
    pub delta: i64,
    pub note: String,
    pub source: String,
    pub task_id: Option<String>,
    pub checked_in_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PeriodBucketDto {
    pub label: String,
    pub period_start: String,
    pub period_end: String,
    pub actual: i64,
    pub target: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct HeatmapDayDto {
    pub date: String,
    pub count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct StrategicGoalAnalyticsDto {
    pub goal_id: String,
    pub cadence: String,
    pub target_count: i64,
    pub current_period_count: i64,
    pub expected_by_now: f64,
    pub pace_status: String,
    pub completion_pct: f64,
    pub periods: Vec<PeriodBucketDto>,
    pub heatmap: Vec<HeatmapDayDto>,
}

// ---------------------------------------------------------------------------
// Validation & Date Helpers
// ---------------------------------------------------------------------------

fn validate_status(status: &str) -> Result<(), AppError> {
    match status {
        "todo" | "in_progress" | "done" => Ok(()),
        other => Err(AppError::Validation(format!(
            "Invalid task status '{other}': must be 'todo', 'in_progress', or 'done'"
        ))),
    }
}

fn validate_priority(priority: i64) -> Result<(), AppError> {
    if (1..=4).contains(&priority) {
        Ok(())
    } else {
        Err(AppError::Validation(format!(
            "Invalid priority {priority}: must be between 1 and 4"
        )))
    }
}

fn validate_cadence(cadence: &str) -> Result<(), AppError> {
    match cadence {
        "weekly" | "monthly" | "quarterly" | "yearly" => Ok(()),
        other => Err(AppError::Validation(format!(
            "Invalid cadence '{other}': must be 'weekly', 'monthly', 'quarterly', or 'yearly'"
        ))),
    }
}

fn validate_goal_exists(conn: &Connection, goal_id: &str) -> Result<(), AppError> {
    let exists: Option<String> = conn
        .query_row(
            "SELECT id FROM strategic_goals WHERE id = ?1",
            params![goal_id],
            |r| r.get(0),
        )
        .optional()?;
    if exists.is_none() {
        return Err(AppError::NotFound(format!(
            "Strategic goal '{goal_id}' not found"
        )));
    }
    Ok(())
}

/// Returns `(period_start_date, period_end_exclusive_date, label)` for `cadence` at `ref_date`
/// shifted back by `offset_periods` (0 = current period, 1 = previous period, etc.).
pub fn period_window(cadence: &str, ref_date: NaiveDate, offset_periods: i32) -> (NaiveDate, NaiveDate, String) {
    match cadence {
        "weekly" => {
            let days_from_mon = ref_date.weekday().num_days_from_monday() as i64;
            let current_mon = ref_date - Duration::days(days_from_mon);
            let start = current_mon - Duration::weeks(offset_periods as i64);
            let end = start + Duration::days(7);
            let label = format!("W{:02}", start.iso_week().week());
            (start, end, label)
        }
        "monthly" => {
            let total_months = ref_date.year() * 12 + (ref_date.month() as i32 - 1) - offset_periods;
            let year = total_months.div_euclid(12);
            let month = (total_months.rem_euclid(12) + 1) as u32;
            let start = NaiveDate::from_ymd_opt(year, month, 1).unwrap_or(ref_date);
            let next_total = total_months + 1;
            let next_year = next_total.div_euclid(12);
            let next_month = (next_total.rem_euclid(12) + 1) as u32;
            let end = NaiveDate::from_ymd_opt(next_year, next_month, 1).unwrap_or(start + Duration::days(30));
            let label = start.format("%b %Y").to_string();
            (start, end, label)
        }
        "quarterly" => {
            let cur_q = (ref_date.month() as i32 - 1) / 3;
            let total_q = ref_date.year() * 4 + cur_q - offset_periods;
            let year = total_q.div_euclid(4);
            let q = total_q.rem_euclid(4);
            let start_month = (q * 3 + 1) as u32;
            let start = NaiveDate::from_ymd_opt(year, start_month, 1).unwrap_or(ref_date);
            let next_q = total_q + 1;
            let next_year = next_q.div_euclid(4);
            let next_month = (next_q.rem_euclid(4) * 3 + 1) as u32;
            let end = NaiveDate::from_ymd_opt(next_year, next_month, 1).unwrap_or(start + Duration::days(90));
            let label = format!("Q{} {}", q + 1, year);
            (start, end, label)
        }
        _ => {
            // yearly
            let year = ref_date.year() - offset_periods;
            let start = NaiveDate::from_ymd_opt(year, 1, 1).unwrap_or(ref_date);
            let end = NaiveDate::from_ymd_opt(year + 1, 1, 1).unwrap_or(start + Duration::days(365));
            let label = format!("{year}");
            (start, end, label)
        }
    }
}

pub fn compute_pace(
    actual: i64,
    target: i64,
    period_start: NaiveDate,
    period_end: NaiveDate,
    today: NaiveDate,
) -> (f64, String) {
    let total_days = (period_end - period_start).num_days().max(1) as f64;
    let elapsed_days = ((today - period_start).num_days() + 1)
        .clamp(1, total_days as i64) as f64;
    let expected = (target as f64) * (elapsed_days / total_days);

    let status = if actual >= target || (actual as f64) >= expected + 0.5 {
        "ahead"
    } else if (actual as f64) >= expected - 0.5 {
        "on_track"
    } else {
        "behind"
    };
    (expected, status.to_string())
}

fn sum_checkins_in_range(
    conn: &Connection,
    goal_id: &str,
    start: NaiveDate,
    end: NaiveDate,
) -> Result<i64, AppError> {
    let start_iso = Utc
        .from_utc_datetime(&start.and_hms_opt(0, 0, 0).unwrap())
        .to_rfc3339();
    let end_iso = Utc
        .from_utc_datetime(&end.and_hms_opt(0, 0, 0).unwrap())
        .to_rfc3339();
    let sum: i64 = conn.query_row(
        "SELECT COALESCE(SUM(delta), 0)
         FROM strategic_checkins
         WHERE goal_id = ?1 AND checked_in_at >= ?2 AND checked_in_at < ?3",
        params![goal_id, start_iso, end_iso],
        |r| r.get(0),
    )?;
    Ok(sum)
}

// ---------------------------------------------------------------------------
// Task Loading Helpers
// ---------------------------------------------------------------------------

fn load_subtasks(conn: &Connection, task_id: &str) -> Result<Vec<SubtaskDto>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id, task_id, title, is_completed, sort_order, created_at
         FROM subtasks
         WHERE task_id = ?1
         ORDER BY sort_order ASC, created_at ASC",
    )?;
    let rows = stmt.query_map(params![task_id], |r| {
        Ok(SubtaskDto {
            id: r.get(0)?,
            task_id: r.get(1)?,
            title: r.get(2)?,
            is_completed: r.get::<_, i64>(3)? != 0,
            sort_order: r.get(4)?,
            created_at: r.get(5)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

fn load_task_tags(conn: &Connection, task_id: &str) -> Result<Vec<String>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT t.name
         FROM task_tags tt
         JOIN tags t ON t.id = tt.tag_id
         WHERE tt.task_id = ?1
         ORDER BY t.name COLLATE NOCASE ASC",
    )?;
    let rows = stmt.query_map(params![task_id], |r| r.get::<_, String>(0))?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

fn get_task_by_id(conn: &Connection, id: &str) -> Result<TaskDto, AppError> {
    let task = conn
        .query_row(
            "SELECT id, title, notes, status, priority, project_name, is_inbox,
                    due_at, reminder_at, reminder_sent_at, due_soon_sent_at,
                    completed_at, strategic_goal_id, sort_order, created_at, updated_at
             FROM tasks WHERE id = ?1",
            params![id],
            |r| {
                Ok(TaskDto {
                    id: r.get(0)?,
                    title: r.get(1)?,
                    notes: r.get(2)?,
                    status: r.get(3)?,
                    priority: r.get(4)?,
                    project_name: r.get(5)?,
                    is_inbox: r.get::<_, i64>(6)? != 0,
                    due_at: r.get(7)?,
                    reminder_at: r.get(8)?,
                    reminder_sent_at: r.get(9)?,
                    due_soon_sent_at: r.get(10)?,
                    completed_at: r.get(11)?,
                    strategic_goal_id: r.get(12)?,
                    sort_order: r.get(13)?,
                    created_at: r.get(14)?,
                    updated_at: r.get(15)?,
                    subtasks: Vec::new(),
                    tags: Vec::new(),
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Task '{id}' not found")))?;

    let mut hydrated = task;
    hydrated.subtasks = load_subtasks(conn, &hydrated.id)?;
    hydrated.tags = load_task_tags(conn, &hydrated.id)?;
    Ok(hydrated)
}

// ---------------------------------------------------------------------------
// Core Implementations — Tactical Tasks
// ---------------------------------------------------------------------------

pub fn list_tasks_impl(
    conn: &Connection,
    view: Option<&str>,
    project_name: Option<&str>,
    include_completed: bool,
) -> Result<Vec<TaskDto>, AppError> {
    let view_name = view.unwrap_or("all");
    let today_end = Utc::now().date_naive().format("%Y-%m-%dT23:59:59Z").to_string();

    let mut sql = String::from(
        "SELECT id FROM tasks WHERE 1=1",
    );
    let mut bind_values: Vec<String> = Vec::new();

    if !include_completed {
        sql.push_str(" AND status != 'done'");
    }

    match view_name {
        "inbox" => {
            sql.push_str(" AND is_inbox = 1");
        }
        "today" => {
            sql.push_str(" AND due_at IS NOT NULL AND due_at <= ?1");
            bind_values.push(today_end);
        }
        "upcoming" => {
            sql.push_str(" AND due_at IS NOT NULL");
        }
        "project" => {
            if let Some(proj) = project_name {
                sql.push_str(" AND project_name = ?1");
                bind_values.push(proj.to_string());
            } else {
                sql.push_str(" AND project_name IS NOT NULL");
            }
        }
        "all" => {}
        other => {
            return Err(AppError::Validation(format!(
                "Invalid task view '{other}': expected 'inbox', 'today', 'upcoming', 'project', or 'all'"
            )));
        }
    }

    sql.push_str(" ORDER BY priority ASC, CASE WHEN due_at IS NULL THEN 1 ELSE 0 END, due_at ASC, sort_order ASC, created_at DESC");

    let mut stmt = conn.prepare(&sql)?;
    let ids: Vec<String> = if bind_values.is_empty() {
        stmt.query_map([], |r| r.get::<_, String>(0))?
            .collect::<Result<Vec<_>, _>>()?
    } else {
        stmt.query_map(params![bind_values[0]], |r| r.get::<_, String>(0))?
            .collect::<Result<Vec<_>, _>>()?
    };

    let mut tasks = Vec::with_capacity(ids.len());
    for id in ids {
        tasks.push(get_task_by_id(conn, &id)?);
    }
    Ok(tasks)
}

pub fn create_task_impl(conn: &Connection, input: CreateTaskInput) -> Result<TaskDto, AppError> {
    let title = input.title.trim();
    if title.is_empty() {
        return Err(AppError::Validation("Task title cannot be empty".into()));
    }
    let status = input.status.unwrap_or_else(|| "todo".to_string());
    validate_status(&status)?;
    let priority = input.priority.unwrap_or(4);
    validate_priority(priority)?;

    if let Some(ref goal_id) = input.strategic_goal_id {
        validate_goal_exists(conn, goal_id)?;
    }

    let project_name = input
        .project_name
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty());
    let is_inbox = input.is_inbox.unwrap_or(project_name.is_none());

    let id = Uuid::new_v4().to_string();
    let now = now_utc_iso();
    let completed_at = if status == "done" {
        Some(now.clone())
    } else {
        None
    };

    let next_order: i64 = conn.query_row(
        "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM tasks",
        [],
        |r| r.get(0),
    )?;

    conn.execute(
        "INSERT INTO tasks (
            id, title, notes, status, priority, project_name, is_inbox,
            due_at, reminder_at, completed_at, strategic_goal_id, sort_order,
            created_at, updated_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
        params![
            id,
            title,
            input.notes.unwrap_or_default(),
            status,
            priority,
            project_name,
            if is_inbox { 1 } else { 0 },
            input.due_at,
            input.reminder_at,
            completed_at,
            input.strategic_goal_id,
            next_order,
            now,
            now,
        ],
    )?;

    // If created already done with a linked goal, record +1 auto check-in
    if status == "done" {
        if let Some(ref goal_id) = input.strategic_goal_id {
            insert_auto_checkin(conn, goal_id, &id, &now)?;
        }
    }

    if let Some(tags) = input.tags {
        set_task_tags_impl(conn, &id, tags)?;
    }

    get_task_by_id(conn, &id)
}

fn insert_auto_checkin(
    conn: &Connection,
    goal_id: &str,
    task_id: &str,
    timestamp: &str,
) -> Result<(), AppError> {
    let checkin_id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT OR IGNORE INTO strategic_checkins (id, goal_id, delta, note, source, task_id, checked_in_at)
         VALUES (?1, ?2, 1, 'Completed linked task', 'task_auto', ?3, ?4)",
        params![checkin_id, goal_id, task_id, timestamp],
    )?;
    Ok(())
}

pub fn update_task_impl(
    conn: &Connection,
    id: &str,
    input: UpdateTaskInput,
) -> Result<TaskDto, AppError> {
    let existing = get_task_by_id(conn, id)?;
    let now = now_utc_iso();

    let title = match input.title {
        Some(t) => {
            let trimmed = t.trim().to_string();
            if trimmed.is_empty() {
                return Err(AppError::Validation("Task title cannot be empty".into()));
            }
            trimmed
        }
        None => existing.title.clone(),
    };
    let notes = input.notes.unwrap_or(existing.notes.clone());
    let status = match input.status {
        Some(s) => {
            validate_status(&s)?;
            s
        }
        None => existing.status.clone(),
    };
    let priority = match input.priority {
        Some(p) => {
            validate_priority(p)?;
            p
        }
        None => existing.priority,
    };
    let project_name = match input.project_name {
        Some(opt) => opt.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()),
        None => existing.project_name.clone(),
    };
    let is_inbox = input.is_inbox.unwrap_or(existing.is_inbox);

    let (due_at, reset_due_soon) = match input.due_at {
        Some(opt) => {
            let changed = opt != existing.due_at;
            (opt, changed)
        }
        None => (existing.due_at.clone(), false),
    };
    let (reminder_at, reset_reminder) = match input.reminder_at {
        Some(opt) => {
            let changed = opt != existing.reminder_at;
            (opt, changed)
        }
        None => (existing.reminder_at.clone(), false),
    };

    let strategic_goal_id = match input.strategic_goal_id {
        Some(opt) => {
            if let Some(ref gid) = opt {
                validate_goal_exists(conn, gid)?;
            }
            opt
        }
        None => existing.strategic_goal_id.clone(),
    };
    let sort_order = input.sort_order.unwrap_or(existing.sort_order);

    let completed_at = if status == "done" && existing.status != "done" {
        Some(now.clone())
    } else if status != "done" {
        None
    } else {
        existing.completed_at.clone()
    };

    let reminder_sent_at = if reset_reminder {
        None
    } else {
        existing.reminder_sent_at.clone()
    };
    let due_soon_sent_at = if reset_due_soon {
        None
    } else {
        existing.due_soon_sent_at.clone()
    };

    conn.execute(
        "UPDATE tasks SET
            title = ?1,
            notes = ?2,
            status = ?3,
            priority = ?4,
            project_name = ?5,
            is_inbox = ?6,
            due_at = ?7,
            reminder_at = ?8,
            reminder_sent_at = ?9,
            due_soon_sent_at = ?10,
            completed_at = ?11,
            strategic_goal_id = ?12,
            sort_order = ?13,
            updated_at = ?14
         WHERE id = ?15",
        params![
            title,
            notes,
            status,
            priority,
            project_name,
            if is_inbox { 1 } else { 0 },
            due_at,
            reminder_at,
            reminder_sent_at,
            due_soon_sent_at,
            completed_at,
            strategic_goal_id,
            sort_order,
            now,
            id,
        ],
    )?;

    // Strategic Goal auto check-in synchronization
    if status == "done" && existing.status != "done" {
        if let Some(ref goal_id) = strategic_goal_id {
            insert_auto_checkin(conn, goal_id, id, &now)?;
        }
    } else if status != "done" && existing.status == "done" {
        conn.execute(
            "DELETE FROM strategic_checkins WHERE task_id = ?1 AND source = 'task_auto'",
            params![id],
        )?;
    }

    get_task_by_id(conn, id)
}

pub fn delete_task_impl(conn: &Connection, id: &str) -> Result<(), AppError> {
    let affected = conn.execute("DELETE FROM tasks WHERE id = ?1", params![id])?;
    if affected == 0 {
        return Err(AppError::NotFound(format!("Task '{id}' not found")));
    }
    Ok(())
}

pub fn list_projects_impl(conn: &Connection) -> Result<Vec<ProjectSummaryDto>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT project_name,
                SUM(CASE WHEN status != 'done' THEN 1 ELSE 0 END) AS active_count,
                COUNT(*) AS total_count
         FROM tasks
         WHERE project_name IS NOT NULL AND TRIM(project_name) != ''
         GROUP BY project_name
         ORDER BY project_name COLLATE NOCASE ASC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(ProjectSummaryDto {
            name: r.get(0)?,
            active_count: r.get(1)?,
            total_count: r.get(2)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

// ---------------------------------------------------------------------------
// Core Implementations — Subtasks & Task Tags
// ---------------------------------------------------------------------------

pub fn add_subtask_impl(
    conn: &Connection,
    task_id: &str,
    title: &str,
) -> Result<SubtaskDto, AppError> {
    let trimmed = title.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation("Subtask title cannot be empty".into()));
    }
    let _ = get_task_by_id(conn, task_id)?;
    let id = Uuid::new_v4().to_string();
    let now = now_utc_iso();
    let sort_order: i64 = conn.query_row(
        "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM subtasks WHERE task_id = ?1",
        params![task_id],
        |r| r.get(0),
    )?;
    conn.execute(
        "INSERT INTO subtasks (id, task_id, title, is_completed, sort_order, created_at)
         VALUES (?1, ?2, ?3, 0, ?4, ?5)",
        params![id, task_id, trimmed, sort_order, now],
    )?;
    Ok(SubtaskDto {
        id,
        task_id: task_id.to_string(),
        title: trimmed.to_string(),
        is_completed: false,
        sort_order,
        created_at: now,
    })
}

pub fn toggle_subtask_impl(
    conn: &Connection,
    subtask_id: &str,
    is_completed: bool,
) -> Result<SubtaskDto, AppError> {
    let affected = conn.execute(
        "UPDATE subtasks SET is_completed = ?1 WHERE id = ?2",
        params![if is_completed { 1 } else { 0 }, subtask_id],
    )?;
    if affected == 0 {
        return Err(AppError::NotFound(format!("Subtask '{subtask_id}' not found")));
    }
    let dto = conn.query_row(
        "SELECT id, task_id, title, is_completed, sort_order, created_at FROM subtasks WHERE id = ?1",
        params![subtask_id],
        |r| {
            Ok(SubtaskDto {
                id: r.get(0)?,
                task_id: r.get(1)?,
                title: r.get(2)?,
                is_completed: r.get::<_, i64>(3)? != 0,
                sort_order: r.get(4)?,
                created_at: r.get(5)?,
            })
        },
    )?;
    Ok(dto)
}

pub fn delete_subtask_impl(conn: &Connection, subtask_id: &str) -> Result<(), AppError> {
    let affected = conn.execute("DELETE FROM subtasks WHERE id = ?1", params![subtask_id])?;
    if affected == 0 {
        return Err(AppError::NotFound(format!("Subtask '{subtask_id}' not found")));
    }
    Ok(())
}

pub fn set_task_tags_impl(
    conn: &Connection,
    task_id: &str,
    tag_names: Vec<String>,
) -> Result<Vec<String>, AppError> {
    let _ = get_task_by_id(conn, task_id)?;
    let now = now_utc_iso();
    conn.execute("DELETE FROM task_tags WHERE task_id = ?1", params![task_id])?;

    for raw in tag_names {
        let name = raw.trim();
        if name.is_empty() {
            continue;
        }
        let tag_id: String = match conn
            .query_row(
                "SELECT id FROM tags WHERE name = ?1 COLLATE NOCASE",
                params![name],
                |r| r.get(0),
            )
            .optional()?
        {
            Some(existing_id) => existing_id,
            None => {
                let new_id = Uuid::new_v4().to_string();
                conn.execute(
                    "INSERT INTO tags (id, name, created_at) VALUES (?1, ?2, ?3)",
                    params![new_id, name, now],
                )?;
                new_id
            }
        };
        conn.execute(
            "INSERT OR IGNORE INTO task_tags (task_id, tag_id) VALUES (?1, ?2)",
            params![task_id, tag_id],
        )?;
    }

    load_task_tags(conn, task_id)
}

// ---------------------------------------------------------------------------
// Core Implementations — Strategic Goals & Analytics
// ---------------------------------------------------------------------------

fn hydrate_goal(conn: &Connection, mut goal: StrategicGoalDto, today: NaiveDate) -> Result<StrategicGoalDto, AppError> {
    let (start, end, _) = period_window(&goal.cadence, today, 0);
    let actual = sum_checkins_in_range(conn, &goal.id, start, end)?;
    let (_, pace) = compute_pace(actual, goal.target_count, start, end, today);
    goal.current_period_count = actual;
    goal.pace_status = pace;
    Ok(goal)
}

pub fn list_strategic_goals_impl(
    conn: &Connection,
    include_archived: bool,
) -> Result<Vec<StrategicGoalDto>, AppError> {
    let sql = if include_archived {
        "SELECT id, title, description, cadence, target_count, unit, color,
                digest_per_week, last_digest_at, is_archived, created_at, updated_at
         FROM strategic_goals
         ORDER BY is_archived ASC, created_at DESC"
    } else {
        "SELECT id, title, description, cadence, target_count, unit, color,
                digest_per_week, last_digest_at, is_archived, created_at, updated_at
         FROM strategic_goals
         WHERE is_archived = 0
         ORDER BY created_at DESC"
    };
    let mut stmt = conn.prepare(sql)?;
    let rows = stmt.query_map([], |r| {
        Ok(StrategicGoalDto {
            id: r.get(0)?,
            title: r.get(1)?,
            description: r.get(2)?,
            cadence: r.get(3)?,
            target_count: r.get(4)?,
            unit: r.get(5)?,
            color: r.get(6)?,
            digest_per_week: r.get(7)?,
            last_digest_at: r.get(8)?,
            is_archived: r.get::<_, i64>(9)? != 0,
            created_at: r.get(10)?,
            updated_at: r.get(11)?,
            current_period_count: 0,
            pace_status: "on_track".to_string(),
        })
    })?;
    let today = Utc::now().date_naive();
    let mut out = Vec::new();
    for row in rows {
        out.push(hydrate_goal(conn, row?, today)?);
    }
    Ok(out)
}

fn get_goal_by_id(conn: &Connection, id: &str) -> Result<StrategicGoalDto, AppError> {
    let goal = conn
        .query_row(
            "SELECT id, title, description, cadence, target_count, unit, color,
                    digest_per_week, last_digest_at, is_archived, created_at, updated_at
             FROM strategic_goals WHERE id = ?1",
            params![id],
            |r| {
                Ok(StrategicGoalDto {
                    id: r.get(0)?,
                    title: r.get(1)?,
                    description: r.get(2)?,
                    cadence: r.get(3)?,
                    target_count: r.get(4)?,
                    unit: r.get(5)?,
                    color: r.get(6)?,
                    digest_per_week: r.get(7)?,
                    last_digest_at: r.get(8)?,
                    is_archived: r.get::<_, i64>(9)? != 0,
                    created_at: r.get(10)?,
                    updated_at: r.get(11)?,
                    current_period_count: 0,
                    pace_status: "on_track".to_string(),
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Strategic goal '{id}' not found")))?;
    hydrate_goal(conn, goal, Utc::now().date_naive())
}

pub fn create_strategic_goal_impl(
    conn: &Connection,
    input: CreateStrategicGoalInput,
) -> Result<StrategicGoalDto, AppError> {
    let title = input.title.trim();
    if title.is_empty() {
        return Err(AppError::Validation("Strategic goal title cannot be empty".into()));
    }
    validate_cadence(&input.cadence)?;
    if input.target_count <= 0 {
        return Err(AppError::Validation("Target count must be greater than 0".into()));
    }
    let digest = input.digest_per_week.unwrap_or(3);
    if !(0..=7).contains(&digest) {
        return Err(AppError::Validation(
            "digest_per_week must be between 0 and 7".into(),
        ));
    }

    let id = Uuid::new_v4().to_string();
    let now = now_utc_iso();
    conn.execute(
        "INSERT INTO strategic_goals (
            id, title, description, cadence, target_count, unit, color,
            digest_per_week, is_archived, created_at, updated_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0, ?9, ?10)",
        params![
            id,
            title,
            input.description.unwrap_or_default(),
            input.cadence,
            input.target_count,
            input.unit.unwrap_or_else(|| "times".to_string()),
            input.color.unwrap_or_else(|| "#4F46E5".to_string()),
            digest,
            now,
            now,
        ],
    )?;
    get_goal_by_id(conn, &id)
}

pub fn update_strategic_goal_impl(
    conn: &Connection,
    id: &str,
    input: UpdateStrategicGoalInput,
) -> Result<StrategicGoalDto, AppError> {
    let existing = get_goal_by_id(conn, id)?;
    let now = now_utc_iso();

    let title = match input.title {
        Some(t) => {
            let trimmed = t.trim().to_string();
            if trimmed.is_empty() {
                return Err(AppError::Validation("Strategic goal title cannot be empty".into()));
            }
            trimmed
        }
        None => existing.title,
    };
    let description = input.description.unwrap_or(existing.description);
    let cadence = match input.cadence {
        Some(c) => {
            validate_cadence(&c)?;
            c
        }
        None => existing.cadence,
    };
    let target_count = match input.target_count {
        Some(tc) if tc > 0 => tc,
        Some(_) => return Err(AppError::Validation("Target count must be greater than 0".into())),
        None => existing.target_count,
    };
    let unit = input.unit.unwrap_or(existing.unit);
    let color = input.color.unwrap_or(existing.color);
    let digest_per_week = match input.digest_per_week {
        Some(d) if (0..=7).contains(&d) => d,
        Some(_) => {
            return Err(AppError::Validation(
                "digest_per_week must be between 0 and 7".into(),
            ))
        }
        None => existing.digest_per_week,
    };
    let is_archived = input.is_archived.unwrap_or(existing.is_archived);

    conn.execute(
        "UPDATE strategic_goals SET
            title = ?1, description = ?2, cadence = ?3, target_count = ?4,
            unit = ?5, color = ?6, digest_per_week = ?7, is_archived = ?8, updated_at = ?9
         WHERE id = ?10",
        params![
            title,
            description,
            cadence,
            target_count,
            unit,
            color,
            digest_per_week,
            if is_archived { 1 } else { 0 },
            now,
            id,
        ],
    )?;
    get_goal_by_id(conn, id)
}

pub fn delete_strategic_goal_impl(conn: &Connection, id: &str) -> Result<(), AppError> {
    let affected = conn.execute("DELETE FROM strategic_goals WHERE id = ?1", params![id])?;
    if affected == 0 {
        return Err(AppError::NotFound(format!("Strategic goal '{id}' not found")));
    }
    Ok(())
}

pub fn log_strategic_checkin_impl(
    conn: &Connection,
    goal_id: &str,
    delta: i64,
    note: Option<String>,
    checked_in_at: Option<String>,
) -> Result<StrategicCheckinDto, AppError> {
    validate_goal_exists(conn, goal_id)?;
    if delta == 0 {
        return Err(AppError::Validation("Check-in delta cannot be 0".into()));
    }
    let id = Uuid::new_v4().to_string();
    let ts = checked_in_at.unwrap_or_else(now_utc_iso);
    let note_text = note.unwrap_or_default();
    conn.execute(
        "INSERT INTO strategic_checkins (id, goal_id, delta, note, source, task_id, checked_in_at)
         VALUES (?1, ?2, ?3, ?4, 'manual', NULL, ?5)",
        params![id, goal_id, delta, note_text, ts],
    )?;
    Ok(StrategicCheckinDto {
        id,
        goal_id: goal_id.to_string(),
        delta,
        note: note_text,
        source: "manual".to_string(),
        task_id: None,
        checked_in_at: ts,
    })
}

pub fn list_strategic_checkins_impl(
    conn: &Connection,
    goal_id: &str,
    limit: u32,
) -> Result<Vec<StrategicCheckinDto>, AppError> {
    validate_goal_exists(conn, goal_id)?;
    let mut stmt = conn.prepare(
        "SELECT id, goal_id, delta, note, source, task_id, checked_in_at
         FROM strategic_checkins
         WHERE goal_id = ?1
         ORDER BY checked_in_at DESC
         LIMIT ?2",
    )?;
    let rows = stmt.query_map(params![goal_id, limit as i64], |r| {
        Ok(StrategicCheckinDto {
            id: r.get(0)?,
            goal_id: r.get(1)?,
            delta: r.get(2)?,
            note: r.get(3)?,
            source: r.get(4)?,
            task_id: r.get(5)?,
            checked_in_at: r.get(6)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn get_strategic_goal_analytics_impl(
    conn: &Connection,
    goal_id: &str,
    periods_count: u32,
    heatmap_days: u32,
    today: NaiveDate,
) -> Result<StrategicGoalAnalyticsDto, AppError> {
    let goal = get_goal_by_id(conn, goal_id)?;
    let p_count = periods_count.clamp(1, 24) as i32;
    let h_days = heatmap_days.clamp(7, 365) as i64;

    let (cur_start, cur_end, _) = period_window(&goal.cadence, today, 0);
    let current_period_count = sum_checkins_in_range(conn, goal_id, cur_start, cur_end)?;
    let (expected_by_now, pace_status) =
        compute_pace(current_period_count, goal.target_count, cur_start, cur_end, today);
    let completion_pct = ((current_period_count as f64 / goal.target_count as f64) * 100.0).clamp(0.0, 999.0);

    let mut periods = Vec::with_capacity(p_count as usize);
    for offset in (0..p_count).rev() {
        let (p_start, p_end, label) = period_window(&goal.cadence, today, offset);
        let actual = sum_checkins_in_range(conn, goal_id, p_start, p_end)?;
        periods.push(PeriodBucketDto {
            label,
            period_start: p_start.format("%Y-%m-%d").to_string(),
            period_end: (p_end - Duration::days(1)).format("%Y-%m-%d").to_string(),
            actual,
            target: goal.target_count,
        });
    }

    // Build daily heatmap
    let heatmap_start = today - Duration::days(h_days - 1);
    let start_iso = Utc
        .from_utc_datetime(&heatmap_start.and_hms_opt(0, 0, 0).unwrap())
        .to_rfc3339();
    let mut stmt = conn.prepare(
        "SELECT substr(checked_in_at, 1, 10) AS day, COALESCE(SUM(delta), 0)
         FROM strategic_checkins
         WHERE goal_id = ?1 AND checked_in_at >= ?2
         GROUP BY day",
    )?;
    let mut day_map = std::collections::HashMap::<String, i64>::new();
    let rows = stmt.query_map(params![goal_id, start_iso], |r| {
        Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))
    })?;
    for row in rows {
        let (day, cnt) = row?;
        day_map.insert(day, cnt);
    }

    let mut heatmap = Vec::with_capacity(h_days as usize);
    for i in 0..h_days {
        let d = heatmap_start + Duration::days(i);
        let key = d.format("%Y-%m-%d").to_string();
        let count = *day_map.get(&key).unwrap_or(&0);
        heatmap.push(HeatmapDayDto { date: key, count });
    }

    Ok(StrategicGoalAnalyticsDto {
        goal_id: goal.id,
        cadence: goal.cadence,
        target_count: goal.target_count,
        current_period_count,
        expected_by_now,
        pace_status,
        completion_pct,
        periods,
        heatmap,
    })
}

// ---------------------------------------------------------------------------
// Tauri Commands
// ---------------------------------------------------------------------------

#[tauri::command]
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

#[tauri::command]
pub fn create_task(state: State<'_, DbState>, input: CreateTaskInput) -> Result<TaskDto, AppError> {
    let conn = state.conn()?;
    create_task_impl(&conn, input)
}

#[tauri::command]
pub fn update_task(
    state: State<'_, DbState>,
    id: String,
    input: UpdateTaskInput,
) -> Result<TaskDto, AppError> {
    let conn = state.conn()?;
    update_task_impl(&conn, &id, input)
}

#[tauri::command]
pub fn delete_task(state: State<'_, DbState>, id: String) -> Result<(), AppError> {
    let conn = state.conn()?;
    delete_task_impl(&conn, &id)
}

#[tauri::command]
pub fn list_projects(state: State<'_, DbState>) -> Result<Vec<ProjectSummaryDto>, AppError> {
    let conn = state.conn()?;
    list_projects_impl(&conn)
}

#[tauri::command]
pub fn add_subtask(
    state: State<'_, DbState>,
    task_id: String,
    title: String,
) -> Result<SubtaskDto, AppError> {
    let conn = state.conn()?;
    add_subtask_impl(&conn, &task_id, &title)
}

#[tauri::command]
pub fn toggle_subtask(
    state: State<'_, DbState>,
    subtask_id: String,
    is_completed: bool,
) -> Result<SubtaskDto, AppError> {
    let conn = state.conn()?;
    toggle_subtask_impl(&conn, &subtask_id, is_completed)
}

#[tauri::command]
pub fn delete_subtask(state: State<'_, DbState>, subtask_id: String) -> Result<(), AppError> {
    let conn = state.conn()?;
    delete_subtask_impl(&conn, &subtask_id)
}

#[tauri::command]
pub fn set_task_tags(
    state: State<'_, DbState>,
    task_id: String,
    tag_names: Vec<String>,
) -> Result<Vec<String>, AppError> {
    let conn = state.conn()?;
    set_task_tags_impl(&conn, &task_id, tag_names)
}

#[tauri::command]
pub fn list_strategic_goals(
    state: State<'_, DbState>,
    include_archived: Option<bool>,
) -> Result<Vec<StrategicGoalDto>, AppError> {
    let conn = state.conn()?;
    list_strategic_goals_impl(&conn, include_archived.unwrap_or(false))
}

#[tauri::command]
pub fn create_strategic_goal(
    state: State<'_, DbState>,
    input: CreateStrategicGoalInput,
) -> Result<StrategicGoalDto, AppError> {
    let conn = state.conn()?;
    create_strategic_goal_impl(&conn, input)
}

#[tauri::command]
pub fn update_strategic_goal(
    state: State<'_, DbState>,
    id: String,
    input: UpdateStrategicGoalInput,
) -> Result<StrategicGoalDto, AppError> {
    let conn = state.conn()?;
    update_strategic_goal_impl(&conn, &id, input)
}

#[tauri::command]
pub fn delete_strategic_goal(state: State<'_, DbState>, id: String) -> Result<(), AppError> {
    let conn = state.conn()?;
    delete_strategic_goal_impl(&conn, &id)
}

#[tauri::command]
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

#[tauri::command]
pub fn list_strategic_checkins(
    state: State<'_, DbState>,
    goal_id: String,
    limit: Option<u32>,
) -> Result<Vec<StrategicCheckinDto>, AppError> {
    let conn = state.conn()?;
    list_strategic_checkins_impl(&conn, &goal_id, limit.unwrap_or(50))
}

#[tauri::command]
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
