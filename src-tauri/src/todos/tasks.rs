use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use uuid::Uuid;

use crate::db::now_utc_iso;
use crate::error::AppError;

use super::types::{
    normalize_utc_timestamp, validate_goal_exists, validate_priority, validate_status,
    CreateTaskInput, ProjectSummaryDto, SubtaskDto, TaskDto, UpdateTaskInput,
};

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

pub fn list_tasks_impl(
    conn: &Connection,
    view: Option<&str>,
    project_name: Option<&str>,
    include_completed: bool,
) -> Result<Vec<TaskDto>, AppError> {
    let view_name = view.unwrap_or("all");
    let today_end = Utc::now()
        .date_naive()
        .format("%Y-%m-%dT23:59:59Z")
        .to_string();

    let mut sql = String::from("SELECT id FROM tasks WHERE 1=1");
    let mut filter_param: Option<String> = None;

    if view_name == "trash" {
        sql.push_str(" AND deleted_at IS NOT NULL");
    } else {
        sql.push_str(" AND deleted_at IS NULL");
        if !include_completed && view_name != "logbook" {
            sql.push_str(" AND status != 'done'");
        }
    }

    match view_name {
        "inbox" => sql.push_str(" AND is_inbox = 1"),
        "today" => {
            sql.push_str(" AND due_at IS NOT NULL AND due_at <= ?1");
            filter_param = Some(today_end);
        }
        "upcoming" => sql.push_str(" AND due_at IS NOT NULL"),
        "project" => {
            if let Some(proj) = project_name {
                sql.push_str(" AND project_name = ?1");
                filter_param = Some(proj.to_string());
            } else {
                sql.push_str(" AND project_name IS NOT NULL");
            }
        }
        "logbook" => sql.push_str(" AND status = 'done'"),
        "trash" => {}
        "all" => {}
        other => {
            return Err(AppError::Validation(format!(
                "Invalid task view '{other}': expected 'inbox', 'today', 'upcoming', 'project', 'logbook', 'trash', or 'all'"
            )));
        }
    }

    if view_name == "logbook" {
        sql.push_str(" ORDER BY COALESCE(completed_at, updated_at) DESC");
    } else if view_name == "trash" {
        sql.push_str(" ORDER BY deleted_at DESC");
    } else {
        sql.push_str(" ORDER BY priority ASC, CASE WHEN due_at IS NULL THEN 1 ELSE 0 END, due_at ASC, sort_order ASC, created_at DESC");
    }

    let mut stmt = conn.prepare(&sql)?;
    let ids: Vec<String> = match filter_param {
        None => stmt
            .query_map([], |r| r.get::<_, String>(0))?
            .collect::<Result<Vec<_>, _>>()?,
        Some(param) => stmt
            .query_map(params![param], |r| r.get::<_, String>(0))?
            .collect::<Result<Vec<_>, _>>()?,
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
    let due_at = match input.due_at {
        Some(raw) if !raw.trim().is_empty() => Some(normalize_utc_timestamp(&raw, "due_at")?),
        _ => None,
    };
    let reminder_at = match input.reminder_at {
        Some(raw) if !raw.trim().is_empty() => Some(normalize_utc_timestamp(&raw, "reminder_at")?),
        _ => None,
    };

    let id = Uuid::new_v4().to_string();
    let now = now_utc_iso();
    let completed_at = if status == "done" {
        Some(now.clone())
    } else {
        None
    };

    let sort_order = match input.sort_order {
        Some(o) => o,
        None => conn.query_row(
            "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM tasks",
            [],
            |r| r.get(0),
        )?,
    };

    let tx = conn.unchecked_transaction()?;
    tx.execute(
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
            due_at,
            reminder_at,
            completed_at,
            input.strategic_goal_id,
            sort_order,
            now,
            now,
        ],
    )?;

    if status == "done" {
        if let Some(ref goal_id) = input.strategic_goal_id {
            insert_auto_checkin(&tx, goal_id, &id, &now)?;
        }
    }

    if let Some(tags) = input.tags {
        set_task_tags_in_conn(&tx, &id, tags)?;
    }

    tx.commit()?;
    get_task_by_id(conn, &id)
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
    let (project_name, project_updated) = match input.project_name {
        Some(opt) => (
            opt.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()),
            true,
        ),
        None => (existing.project_name.clone(), false),
    };
    let is_inbox = match input.is_inbox {
        Some(v) => v,
        None if project_updated => project_name.is_none(),
        None => existing.is_inbox,
    };

    let (due_at, reset_due_soon) = match input.due_at {
        Some(opt) => {
            let norm = match opt {
                Some(raw) if !raw.trim().is_empty() => Some(normalize_utc_timestamp(&raw, "due_at")?),
                _ => None,
            };
            let changed = norm != existing.due_at;
            (norm, changed)
        }
        None => (existing.due_at.clone(), false),
    };
    let (reminder_at, reset_reminder) = match input.reminder_at {
        Some(opt) => {
            let norm = match opt {
                Some(raw) if !raw.trim().is_empty() => {
                    Some(normalize_utc_timestamp(&raw, "reminder_at")?)
                }
                _ => None,
            };
            let changed = norm != existing.reminder_at;
            (norm, changed)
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

    let tx = conn.unchecked_transaction()?;
    tx.execute(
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

    if status == "done" {
        let goal_changed = strategic_goal_id != existing.strategic_goal_id;
        if existing.status != "done" || goal_changed {
            tx.execute(
                "DELETE FROM strategic_checkins WHERE task_id = ?1 AND source = 'task_auto'",
                params![id],
            )?;
            if let Some(ref goal_id) = strategic_goal_id {
                insert_auto_checkin(&tx, goal_id, id, &now)?;
            }
        }
    } else if existing.status == "done" {
        tx.execute(
            "DELETE FROM strategic_checkins WHERE task_id = ?1 AND source = 'task_auto'",
            params![id],
        )?;
    }

    tx.commit()?;
    get_task_by_id(conn, id)
}

pub fn delete_task_impl(conn: &Connection, id: &str) -> Result<(), AppError> {
    let now = now_utc_iso();
    let affected = conn.execute(
        "UPDATE tasks SET deleted_at = ?2 WHERE id = ?1 AND deleted_at IS NULL",
        params![id, &now],
    )?;
    if affected == 0 {
        return Err(AppError::NotFound(format!("Task '{id}' not found")));
    }
    Ok(())
}

pub fn restore_task_impl(conn: &Connection, id: &str) -> Result<TaskDto, AppError> {
    let affected = conn.execute(
        "UPDATE tasks SET deleted_at = NULL WHERE id = ?1 AND deleted_at IS NOT NULL",
        params![id],
    )?;
    if affected == 0 {
        return Err(AppError::NotFound(format!("Deleted task '{id}' not found")));
    }
    get_task_by_id(conn, id)
}

pub fn permanent_delete_task_impl(conn: &Connection, id: &str) -> Result<(), AppError> {
    let affected = conn.execute("DELETE FROM tasks WHERE id = ?1", params![id])?;
    if affected == 0 {
        return Err(AppError::NotFound(format!("Task '{id}' not found")));
    }
    Ok(())
}

pub fn empty_task_trash_impl(conn: &Connection) -> Result<(), AppError> {
    conn.execute("DELETE FROM tasks WHERE deleted_at IS NOT NULL", [])?;
    Ok(())
}

pub fn list_projects_impl(conn: &Connection) -> Result<Vec<ProjectSummaryDto>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT project_name,
                SUM(CASE WHEN status != 'done' THEN 1 ELSE 0 END) AS active_count,
                COUNT(*) AS total_count
         FROM tasks
         WHERE deleted_at IS NULL AND project_name IS NOT NULL AND TRIM(project_name) != ''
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
        return Err(AppError::NotFound(format!(
            "Subtask '{subtask_id}' not found"
        )));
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
        return Err(AppError::NotFound(format!(
            "Subtask '{subtask_id}' not found"
        )));
    }
    Ok(())
}

fn set_task_tags_in_conn(
    conn: &Connection,
    task_id: &str,
    tag_names: Vec<String>,
) -> Result<Vec<String>, AppError> {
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

pub fn set_task_tags_impl(
    conn: &Connection,
    task_id: &str,
    tag_names: Vec<String>,
) -> Result<Vec<String>, AppError> {
    let _ = get_task_by_id(conn, task_id)?;
    let tx = conn.unchecked_transaction()?;
    let tags = set_task_tags_in_conn(&tx, task_id, tag_names)?;
    tx.commit()?;
    Ok(tags)
}
