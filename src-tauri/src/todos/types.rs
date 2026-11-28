use chrono::{DateTime, NaiveDate, SecondsFormat, TimeZone, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::error::AppError;

fn deserialize_double_option<'de, T, D>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    T: Deserialize<'de>,
    D: serde::Deserializer<'de>,
{
    Deserialize::deserialize(deserializer).map(Some)
}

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
    pub sort_order: Option<i64>,
    pub tags: Option<Vec<String>>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct UpdateTaskInput {
    pub title: Option<String>,
    pub notes: Option<String>,
    pub status: Option<String>,
    pub priority: Option<i64>,
    #[serde(deserialize_with = "deserialize_double_option")]
    pub project_name: Option<Option<String>>,
    pub is_inbox: Option<bool>,
    #[serde(deserialize_with = "deserialize_double_option")]
    pub due_at: Option<Option<String>>,
    #[serde(deserialize_with = "deserialize_double_option")]
    pub reminder_at: Option<Option<String>>,
    #[serde(deserialize_with = "deserialize_double_option")]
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

pub(crate) fn validate_status(status: &str) -> Result<(), AppError> {
    match status {
        "todo" | "in_progress" | "done" => Ok(()),
        other => Err(AppError::Validation(format!(
            "Invalid task status '{other}': must be 'todo', 'in_progress', or 'done'"
        ))),
    }
}

pub(crate) fn validate_priority(priority: i64) -> Result<(), AppError> {
    if (1..=4).contains(&priority) {
        Ok(())
    } else {
        Err(AppError::Validation(format!(
            "Invalid priority {priority}: must be between 1 and 4"
        )))
    }
}

pub(crate) fn validate_cadence(cadence: &str) -> Result<(), AppError> {
    match cadence {
        "weekly" | "monthly" | "quarterly" | "yearly" => Ok(()),
        other => Err(AppError::Validation(format!(
            "Invalid cadence '{other}': must be 'weekly', 'monthly', 'quarterly', or 'yearly'"
        ))),
    }
}

pub(crate) fn validate_goal_exists(conn: &Connection, goal_id: &str) -> Result<(), AppError> {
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

pub(crate) fn normalize_utc_timestamp(raw: &str, field: &str) -> Result<String, AppError> {
    let trimmed = raw.trim();
    if let Ok(dt) = DateTime::parse_from_rfc3339(trimmed) {
        return Ok(dt
            .with_timezone(&Utc)
            .to_rfc3339_opts(SecondsFormat::Secs, true));
    }
    if let Ok(date) = NaiveDate::parse_from_str(trimmed, "%Y-%m-%d") {
        let dt = Utc.from_utc_datetime(&date.and_hms_opt(23, 59, 59).unwrap());
        return Ok(dt.to_rfc3339_opts(SecondsFormat::Secs, true));
    }
    Err(AppError::Validation(format!(
        "Invalid timestamp for '{field}': expected RFC3339 or YYYY-MM-DD, got '{trimmed}'"
    )))
}
