use chrono::{Datelike, Duration, NaiveDate, SecondsFormat, TimeZone, Utc};
use rusqlite::{params, Connection, OptionalExtension, Row};
use uuid::Uuid;

use crate::db::now_utc_iso;
use crate::error::AppError;

use super::types::{
    normalize_utc_timestamp, validate_cadence, validate_goal_exists, CreateStrategicGoalInput,
    HeatmapDayDto, PeriodBucketDto, StrategicCheckinDto, StrategicGoalAnalyticsDto,
    StrategicGoalDto, UpdateStrategicGoalInput,
};

const GOAL_SELECT_COLS: &str =
    "id, title, description, cadence, target_count, unit, color,
     digest_per_week, last_digest_at, is_archived, created_at, updated_at";

fn map_goal_row(r: &Row<'_>) -> rusqlite::Result<StrategicGoalDto> {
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
}

/// Returns `(period_start_date, period_end_exclusive_date, label)` for `cadence` at `ref_date`
/// shifted back by `offset_periods` (0 = current period, 1 = previous period, etc.).
pub fn period_window(
    cadence: &str,
    ref_date: NaiveDate,
    offset_periods: i32,
) -> (NaiveDate, NaiveDate, String) {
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
            let total_months =
                ref_date.year() * 12 + (ref_date.month() as i32 - 1) - offset_periods;
            let year = total_months.div_euclid(12);
            let month = (total_months.rem_euclid(12) + 1) as u32;
            let start = NaiveDate::from_ymd_opt(year, month, 1).unwrap_or(ref_date);
            let next_total = total_months + 1;
            let next_year = next_total.div_euclid(12);
            let next_month = (next_total.rem_euclid(12) + 1) as u32;
            let end = NaiveDate::from_ymd_opt(next_year, next_month, 1)
                .unwrap_or(start + Duration::days(30));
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
            let end = NaiveDate::from_ymd_opt(next_year, next_month, 1)
                .unwrap_or(start + Duration::days(90));
            let label = format!("Q{} {}", q + 1, year);
            (start, end, label)
        }
        _ => {
            let year = ref_date.year() - offset_periods;
            let start = NaiveDate::from_ymd_opt(year, 1, 1).unwrap_or(ref_date);
            let end =
                NaiveDate::from_ymd_opt(year + 1, 1, 1).unwrap_or(start + Duration::days(365));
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
    let elapsed_days = ((today - period_start).num_days() + 1).clamp(1, total_days as i64) as f64;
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
        .to_rfc3339_opts(SecondsFormat::Secs, true);
    let end_iso = Utc
        .from_utc_datetime(&end.and_hms_opt(0, 0, 0).unwrap())
        .to_rfc3339_opts(SecondsFormat::Secs, true);
    let sum: i64 = conn.query_row(
        "SELECT COALESCE(SUM(delta), 0)
         FROM strategic_checkins
         WHERE goal_id = ?1 AND checked_in_at >= ?2 AND checked_in_at < ?3",
        params![goal_id, start_iso, end_iso],
        |r| r.get(0),
    )?;
    Ok(sum)
}

fn hydrate_goal(
    conn: &Connection,
    mut goal: StrategicGoalDto,
    today: NaiveDate,
) -> Result<StrategicGoalDto, AppError> {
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
        format!(
            "SELECT {GOAL_SELECT_COLS} FROM strategic_goals ORDER BY is_archived ASC, created_at DESC"
        )
    } else {
        format!(
            "SELECT {GOAL_SELECT_COLS} FROM strategic_goals WHERE is_archived = 0 ORDER BY created_at DESC"
        )
    };
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([], map_goal_row)?;
    let today = Utc::now().date_naive();
    let mut out = Vec::new();
    for row in rows {
        out.push(hydrate_goal(conn, row?, today)?);
    }
    Ok(out)
}

fn get_goal_by_id(conn: &Connection, id: &str) -> Result<StrategicGoalDto, AppError> {
    let sql = format!("SELECT {GOAL_SELECT_COLS} FROM strategic_goals WHERE id = ?1");
    let goal = conn
        .query_row(&sql, params![id], map_goal_row)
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
        return Err(AppError::Validation(
            "Strategic goal title cannot be empty".into(),
        ));
    }
    validate_cadence(&input.cadence)?;
    if input.target_count <= 0 {
        return Err(AppError::Validation(
            "Target count must be greater than 0".into(),
        ));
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
                return Err(AppError::Validation(
                    "Strategic goal title cannot be empty".into(),
                ));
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
        Some(_) => {
            return Err(AppError::Validation(
                "Target count must be greater than 0".into(),
            ))
        }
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
        return Err(AppError::NotFound(format!(
            "Strategic goal '{id}' not found"
        )));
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
    let ts = match checked_in_at {
        Some(raw) if !raw.trim().is_empty() => normalize_utc_timestamp(&raw, "checked_in_at")?,
        _ => now_utc_iso(),
    };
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
    let completion_pct =
        ((current_period_count as f64 / goal.target_count as f64) * 100.0).clamp(0.0, 999.0);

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

    let heatmap_start = today - Duration::days(h_days - 1);
    let start_iso = Utc
        .from_utc_datetime(&heatmap_start.and_hms_opt(0, 0, 0).unwrap())
        .to_rfc3339_opts(SecondsFormat::Secs, true);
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
