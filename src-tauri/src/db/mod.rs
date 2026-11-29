use std::path::Path;
use std::sync::{Arc, Mutex, MutexGuard};

use chrono::SecondsFormat;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::error::AppError;

pub const SCHEMA_SQL: &str = include_str!("schema.sql");

pub struct DbState(pub Arc<Mutex<Connection>>);

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AppSettingsDto {
    pub theme: String,
    pub enable_local_models: bool,
    pub enable_only_local_models: bool,
    pub due_soon_minutes: u32,
    pub quiet_hours_enabled: bool,
    pub quiet_hours_start: String,
    pub quiet_hours_end: String,
    pub llama_server_port: u16,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct PartialAppSettings {
    pub theme: Option<String>,
    pub enable_local_models: Option<bool>,
    pub enable_only_local_models: Option<bool>,
    pub due_soon_minutes: Option<u32>,
    pub quiet_hours_enabled: Option<bool>,
    pub quiet_hours_start: Option<String>,
    pub quiet_hours_end: Option<String>,
    pub llama_server_port: Option<u16>,
}

pub fn now_utc_iso() -> String {
    chrono::Utc::now().to_rfc3339_opts(SecondsFormat::Secs, true)
}

impl DbState {
    pub fn open(path: &Path) -> Result<Self, AppError> {
        if let Some(parent) = path.parent() {
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent)?;
            }
        }
        let conn = Connection::open(path)?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA foreign_keys = ON;
             PRAGMA busy_timeout = 5000;",
        )?;
        Self::init_connection(&conn)?;
        Ok(Self(Arc::new(Mutex::new(conn))))
    }

    pub fn open_in_memory() -> Result<Self, AppError> {
        let conn = Connection::open_in_memory()?;
        conn.execute_batch(
            "PRAGMA foreign_keys = ON;
             PRAGMA busy_timeout = 5000;",
        )?;
        Self::init_connection(&conn)?;
        Ok(Self(Arc::new(Mutex::new(conn))))
    }

    pub fn init_connection(conn: &Connection) -> Result<(), AppError> {
        conn.execute_batch(SCHEMA_SQL)?;
        migrate_notes_soft_delete(conn)?;
        seed_default_settings(conn)?;
        Ok(())
    }

    pub fn conn(&self) -> Result<MutexGuard<'_, Connection>, AppError> {
        self.0
            .lock()
            .map_err(|err| AppError::Lock(format!("Database mutex poisoned: {err}")))
    }
}

pub fn migrate_notes_soft_delete(conn: &Connection) -> Result<(), AppError> {
    for table in ["notebooks", "sections", "pages", "tasks"] {
        let mut stmt = conn.prepare(&format!("PRAGMA table_info({table})"))?;
        let cols = stmt.query_map([], |row| row.get::<_, String>(1))?;
        let mut has_deleted_at = false;
        for col in cols {
            if col? == "deleted_at" {
                has_deleted_at = true;
                break;
            }
        }
        if !has_deleted_at {
            conn.execute_batch(&format!(
                "ALTER TABLE {table} ADD COLUMN deleted_at TEXT NULL;"
            ))?;
        }
    }
    Ok(())
}

pub fn seed_default_settings(conn: &Connection) -> Result<(), AppError> {
    let now = now_utc_iso();
    let defaults = [
        ("theme", "\"system\""),
        ("enable_local_models", "false"),
        ("enable_only_local_models", "false"),
        ("due_soon_minutes", "15"),
        ("quiet_hours_enabled", "true"),
        ("quiet_hours_start", "\"22:00\""),
        ("quiet_hours_end", "\"08:00\""),
        ("llama_server_port", "11435"),
    ];

    let mut stmt = conn.prepare(
        "INSERT OR IGNORE INTO app_settings (key, value_json, updated_at) VALUES (?1, ?2, ?3)",
    )?;
    for (key, value_json) in defaults {
        stmt.execute(params![key, value_json, &now])?;
    }
    Ok(())
}

fn read_setting_json<T: for<'de> Deserialize<'de>>(
    conn: &Connection,
    key: &str,
    default_val: T,
) -> Result<T, AppError> {
    let mut stmt = conn.prepare("SELECT value_json FROM app_settings WHERE key = ?1")?;
    let mut rows = stmt.query(params![key])?;
    if let Some(row) = rows.next()? {
        let raw: String = row.get(0)?;
        Ok(serde_json::from_str(&raw)?)
    } else {
        Ok(default_val)
    }
}

pub fn get_settings_inner(conn: &Connection) -> Result<AppSettingsDto, AppError> {
    Ok(AppSettingsDto {
        theme: read_setting_json(conn, "theme", "system".to_string())?,
        enable_local_models: read_setting_json(conn, "enable_local_models", false)?,
        enable_only_local_models: read_setting_json(conn, "enable_only_local_models", false)?,
        due_soon_minutes: read_setting_json(conn, "due_soon_minutes", 15)?,
        quiet_hours_enabled: read_setting_json(conn, "quiet_hours_enabled", true)?,
        quiet_hours_start: read_setting_json(conn, "quiet_hours_start", "22:00".to_string())?,
        quiet_hours_end: read_setting_json(conn, "quiet_hours_end", "08:00".to_string())?,
        llama_server_port: read_setting_json(conn, "llama_server_port", 11435)?,
    })
}

fn validate_hh_mm(value: &str, field_name: &str) -> Result<(), AppError> {
    let bytes = value.as_bytes();
    if bytes.len() != 5 || bytes[2] != b':' {
        return Err(AppError::Validation(format!(
            "{field_name} must be formatted as HH:MM (24-hour)"
        )));
    }
    if !bytes[0].is_ascii_digit()
        || !bytes[1].is_ascii_digit()
        || !bytes[3].is_ascii_digit()
        || !bytes[4].is_ascii_digit()
    {
        return Err(AppError::Validation(format!(
            "{field_name} must contain only ASCII digits in HH:MM"
        )));
    }
    let hh: u8 = value[0..2]
        .parse()
        .map_err(|_| AppError::Validation(format!("Invalid hour in {field_name}")))?;
    let mm: u8 = value[3..5]
        .parse()
        .map_err(|_| AppError::Validation(format!("Invalid minute in {field_name}")))?;
    if hh >= 24 || mm >= 60 {
        return Err(AppError::Validation(format!(
            "{field_name} out of range: must be 00:00..23:59"
        )));
    }
    Ok(())
}

fn upsert_setting<T: Serialize>(
    conn: &Connection,
    key: &str,
    value: &T,
    now: &str,
) -> Result<(), AppError> {
    let value_json = serde_json::to_string(value)?;
    conn.execute(
        "INSERT INTO app_settings (key, value_json, updated_at)
         VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET
           value_json = excluded.value_json,
           updated_at = excluded.updated_at",
        params![key, value_json, now],
    )?;
    Ok(())
}

pub fn update_settings_inner(
    conn: &Connection,
    patch: PartialAppSettings,
) -> Result<AppSettingsDto, AppError> {
    if let Some(ref theme) = patch.theme {
        if theme != "system" && theme != "dark" && theme != "light" {
            return Err(AppError::Validation(format!(
                "Invalid theme '{theme}': expected 'system', 'dark', or 'light'"
            )));
        }
    }
    if let Some(due_soon) = patch.due_soon_minutes {
        if due_soon > 1440 {
            return Err(AppError::Validation(
                "due_soon_minutes must be <= 1440".to_string(),
            ));
        }
    }
    if let Some(ref start) = patch.quiet_hours_start {
        validate_hh_mm(start, "quiet_hours_start")?;
    }
    if let Some(ref end) = patch.quiet_hours_end {
        validate_hh_mm(end, "quiet_hours_end")?;
    }
    if let Some(port) = patch.llama_server_port {
        if port < 1024 {
            return Err(AppError::Validation(
                "llama_server_port must be >= 1024".to_string(),
            ));
        }
    }

    let now = now_utc_iso();
    let tx = conn.unchecked_transaction()?;

    if let Some(ref theme) = patch.theme {
        upsert_setting(&tx, "theme", theme, &now)?;
    }
    if let Some(enable_local_models) = patch.enable_local_models {
        upsert_setting(&tx, "enable_local_models", &enable_local_models, &now)?;
    }
    if let Some(enable_only_local_models) = patch.enable_only_local_models {
        upsert_setting(
            &tx,
            "enable_only_local_models",
            &enable_only_local_models,
            &now,
        )?;
    }
    if let Some(due_soon_minutes) = patch.due_soon_minutes {
        upsert_setting(&tx, "due_soon_minutes", &due_soon_minutes, &now)?;
    }
    if let Some(quiet_hours_enabled) = patch.quiet_hours_enabled {
        upsert_setting(&tx, "quiet_hours_enabled", &quiet_hours_enabled, &now)?;
    }
    if let Some(ref quiet_hours_start) = patch.quiet_hours_start {
        upsert_setting(&tx, "quiet_hours_start", quiet_hours_start, &now)?;
    }
    if let Some(ref quiet_hours_end) = patch.quiet_hours_end {
        upsert_setting(&tx, "quiet_hours_end", quiet_hours_end, &now)?;
    }
    if let Some(llama_server_port) = patch.llama_server_port {
        upsert_setting(&tx, "llama_server_port", &llama_server_port, &now)?;
    }

    tx.commit()?;
    get_settings_inner(conn)
}

#[tauri::command]
pub fn get_settings(state: State<'_, DbState>) -> Result<AppSettingsDto, AppError> {
    let conn = state.conn()?;
    get_settings_inner(&conn)
}

#[tauri::command]
pub fn update_settings(
    state: State<'_, DbState>,
    patch: PartialAppSettings,
) -> Result<AppSettingsDto, AppError> {
    let conn = state.conn()?;
    update_settings_inner(&conn, patch)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn error_serializes_with_code_and_message() {
        let err = AppError::Validation("bad input".to_string());
        let json = serde_json::to_value(&err).expect("serialize AppError");
        assert_eq!(json["code"], "VALIDATION_ERROR");
        assert_eq!(json["message"], "Validation error: bad input");
    }

    #[test]
    fn in_memory_db_enables_fk_and_seeds_defaults() {
        let db = DbState::open_in_memory().expect("open in-memory db");
        let conn = db.conn().expect("lock db");
        let fk: i64 = conn
            .query_row("PRAGMA foreign_keys;", [], |r| r.get(0))
            .expect("query fk pragma");
        assert_eq!(fk, 1);

        let settings = get_settings_inner(&conn).expect("read default settings");
        assert_eq!(
            settings,
            AppSettingsDto {
                theme: "system".to_string(),
                enable_local_models: false,
                enable_only_local_models: false,
                due_soon_minutes: 15,
                quiet_hours_enabled: true,
                quiet_hours_start: "22:00".to_string(),
                quiet_hours_end: "08:00".to_string(),
                llama_server_port: 11435,
            }
        );
    }

    #[test]
    fn partial_settings_update_and_validation() {
        let db = DbState::open_in_memory().expect("open in-memory db");
        let conn = db.conn().expect("lock db");

        let updated = update_settings_inner(
            &conn,
            PartialAppSettings {
                theme: Some("light".to_string()),
                enable_local_models: Some(true),
                ..Default::default()
            },
        )
        .expect("update valid partial settings");

        assert_eq!(updated.theme, "light");
        assert!(updated.enable_local_models);
        assert!(!updated.enable_only_local_models);
        assert_eq!(updated.due_soon_minutes, 15);
        assert_eq!(updated.llama_server_port, 11435);

        let bad_theme = update_settings_inner(
            &conn,
            PartialAppSettings {
                theme: Some("sepia".to_string()),
                ..Default::default()
            },
        );
        assert!(matches!(bad_theme, Err(AppError::Validation(_))));

        let bad_time = update_settings_inner(
            &conn,
            PartialAppSettings {
                quiet_hours_start: Some("25:00".to_string()),
                ..Default::default()
            },
        );
        assert!(matches!(bad_time, Err(AppError::Validation(_))));

        let bad_port = update_settings_inner(
            &conn,
            PartialAppSettings {
                llama_server_port: Some(80),
                ..Default::default()
            },
        );
        assert!(matches!(bad_port, Err(AppError::Validation(_))));

        let bad_due = update_settings_inner(
            &conn,
            PartialAppSettings {
                due_soon_minutes: Some(2000),
                ..Default::default()
            },
        );
        assert!(matches!(bad_due, Err(AppError::Validation(_))));
    }
}
