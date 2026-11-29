use std::path::PathBuf;

use luminaflow_lib::db::{
    get_settings_inner, now_utc_iso, update_settings_inner, DbState, PartialAppSettings, SCHEMA_SQL,
};
use luminaflow_lib::error::AppError;
use rusqlite::params;

struct TempDirGuard {
    path: PathBuf,
}

impl TempDirGuard {
    fn new(prefix: &str) -> Self {
        let dir = std::env::temp_dir().join(format!("{prefix}_{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).expect("create temp test dir");
        Self { path: dir }
    }
}

impl Drop for TempDirGuard {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.path);
    }
}

#[test]
fn migrations_and_idempotency_test() {
    let temp = TempDirGuard::new("luminaflow_db_mig");
    let db_path = temp.path.join("nested").join("luminaflow.db");

    let state = DbState::open(&db_path).expect("open file db");
    {
        let conn = state.conn().expect("lock db");
        // Re-run schema idempotently
        conn.execute_batch(SCHEMA_SQL).expect("idempotent re-run");

        let fk: i64 = conn
            .query_row("PRAGMA foreign_keys;", [], |r| r.get(0))
            .expect("read foreign_keys");
        assert_eq!(fk, 1);

        let journal_mode: String = conn
            .query_row("PRAGMA journal_mode;", [], |r| r.get(0))
            .expect("read journal_mode");
        assert_eq!(journal_mode.to_lowercase(), "wal");

        let expected_tables = [
            "notebooks",
            "sections",
            "pages",
            "pages_fts",
            "tags",
            "page_tags",
            "strategic_goals",
            "tasks",
            "subtasks",
            "task_tags",
            "strategic_checkins",
            "chat_sessions",
            "chat_messages",
            "local_models",
            "app_settings",
        ];

        for tbl in expected_tables {
            let count: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?1;",
                    params![tbl],
                    |r| r.get(0),
                )
                .expect("query sqlite_master");
            assert_eq!(count, 1, "expected table '{tbl}' to exist");
        }
    }
    drop(state);

    // Re-open existing DB file to verify persistence & idempotent startup
    let reopened = DbState::open(&db_path).expect("re-open existing db");
    let conn = reopened.conn().expect("lock reopened db");
    let settings = get_settings_inner(&conn).expect("get settings after reopen");
    assert_eq!(settings.theme, "system");
}

#[test]
fn app_settings_defaults_and_partial_update_test() {
    let db = DbState::open_in_memory().expect("open in-memory db");
    let conn = db.conn().expect("lock db");

    let initial = get_settings_inner(&conn).expect("initial settings");
    assert_eq!(initial.theme, "system");
    assert!(!initial.enable_local_models);
    assert!(!initial.enable_only_local_models);
    assert_eq!(initial.due_soon_minutes, 15);
    assert!(initial.quiet_hours_enabled);
    assert_eq!(initial.quiet_hours_start, "22:00");
    assert_eq!(initial.quiet_hours_end, "08:00");
    assert_eq!(initial.llama_server_port, 11435);

    let patched = update_settings_inner(
        &conn,
        PartialAppSettings {
            theme: Some("light".to_string()),
            enable_local_models: Some(true),
            ..Default::default()
        },
    )
    .expect("partial update");

    assert_eq!(patched.theme, "light");
    assert!(patched.enable_local_models);
    assert_eq!(patched.due_soon_minutes, 15);
    assert_eq!(patched.quiet_hours_start, "22:00");

    let invalid = update_settings_inner(
        &conn,
        PartialAppSettings {
            llama_server_port: Some(500),
            ..Default::default()
        },
    )
    .expect_err("port < 1024 must fail");

    assert!(matches!(invalid, AppError::Validation(_)));
    let serialized = serde_json::to_value(&invalid).expect("serialize error");
    assert_eq!(serialized["code"], "VALIDATION_ERROR");
    assert!(serialized["message"]
        .as_str()
        .unwrap_or_default()
        .contains("1024"));
}

#[test]
fn fts5_triggers_and_queries_test() {
    let db = DbState::open_in_memory().expect("open in-memory db");
    let conn = db.conn().expect("lock db");
    let now = now_utc_iso();

    conn.execute(
        "INSERT INTO notebooks (id, title, created_at, updated_at) VALUES (?1, ?2, ?3, ?3)",
        params!["nb1", "Engineering", &now],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO sections (id, notebook_id, title, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)",
        params!["sec1", "nb1", "Architecture", &now],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO pages (id, section_id, parent_page_id, title, plain_text, created_at, updated_at)
         VALUES (?1, ?2, NULL, ?3, ?4, ?5, ?5)",
        params!["p1", "sec1", "Rust Ownership", "Borrow checker rules and lifetimes", &now],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO pages (id, section_id, parent_page_id, title, plain_text, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
        params!["p2", "sec1", "p1", "Interior Mutability", "RefCell and Mutex patterns", &now],
    )
    .unwrap();

    conn.execute(
        "INSERT INTO tags (id, name, created_at) VALUES (?1, ?2, ?3)",
        params!["t1", "rustlang", &now],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO page_tags (page_id, tag_id) VALUES (?1, ?2)",
        params!["p1", "t1"],
    )
    .unwrap();

    // Match on title, plain_text, and tags_text
    let title_hits: Vec<String> = conn
        .prepare("SELECT page_id FROM pages_fts WHERE pages_fts MATCH 'Ownership'")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .map(|r| r.unwrap())
        .collect();
    assert_eq!(title_hits, vec!["p1"]);

    let body_hits: Vec<String> = conn
        .prepare("SELECT page_id FROM pages_fts WHERE pages_fts MATCH 'RefCell'")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .map(|r| r.unwrap())
        .collect();
    assert_eq!(body_hits, vec!["p2"]);

    let tag_hits: Vec<String> = conn
        .prepare("SELECT page_id FROM pages_fts WHERE pages_fts MATCH 'rustlang'")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .map(|r| r.unwrap())
        .collect();
    assert_eq!(tag_hits, vec!["p1"]);

    // Update page title & plain_text: old token stops matching, tag remains indexed
    conn.execute(
        "UPDATE pages SET title = 'Async Runtimes', plain_text = 'Tokio tasks and channels' WHERE id = 'p1'",
        [],
    )
    .unwrap();

    let old_hits: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM pages_fts WHERE pages_fts MATCH 'Ownership'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(old_hits, 0);

    let new_hits: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM pages_fts WHERE pages_fts MATCH 'Tokio'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(new_hits, 1);

    let preserved_tag_hits: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM pages_fts WHERE pages_fts MATCH 'rustlang'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(preserved_tag_hits, 1);

    // Detach tag: tags_text cleared in pages_fts
    conn.execute(
        "DELETE FROM page_tags WHERE page_id = 'p1' AND tag_id = 't1'",
        [],
    )
    .unwrap();

    let after_detach: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM pages_fts WHERE pages_fts MATCH 'rustlang'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(after_detach, 0);
}

#[test]
fn cascade_delete_and_fts_cleanup_test() {
    let db = DbState::open_in_memory().expect("open in-memory db");
    let conn = db.conn().expect("lock db");
    let now = now_utc_iso();

    conn.execute(
        "INSERT INTO notebooks (id, title, created_at, updated_at) VALUES (?1, ?2, ?3, ?3)",
        params!["nb1", "Work", &now],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO sections (id, notebook_id, title, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)",
        params!["sec1", "nb1", "Specs", &now],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO pages (id, section_id, parent_page_id, title, plain_text, created_at, updated_at)
         VALUES (?1, ?2, NULL, ?3, ?4, ?5, ?5)",
        params!["p1", "sec1", "Parent Spec", "Alpha content", &now],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO pages (id, section_id, parent_page_id, title, plain_text, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
        params!["p2", "sec1", "p1", "Child Spec", "Beta content", &now],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO pages (id, section_id, parent_page_id, title, plain_text, created_at, updated_at)
         VALUES (?1, ?2, NULL, ?3, ?4, ?5, ?5)",
        params!["p3", "sec1", "Sibling Spec", "Gamma content", &now],
    )
    .unwrap();

    // Deleting parent page p1 cascades to subpage p2 and removes both from pages_fts
    conn.execute("DELETE FROM pages WHERE id = 'p1'", []).unwrap();
    let remaining_pages: i64 = conn
        .query_row("SELECT COUNT(*) FROM pages", [], |r| r.get(0))
        .unwrap();
    assert_eq!(remaining_pages, 1);

    let fts_after_page_del: i64 = conn
        .query_row("SELECT COUNT(*) FROM pages_fts", [], |r| r.get(0))
        .unwrap();
    assert_eq!(fts_after_page_del, 1);

    // Deleting notebook nb1 cascades through sections -> pages (p3) -> pages_fts
    conn.execute("DELETE FROM notebooks WHERE id = 'nb1'", [])
        .unwrap();
    let remaining_sections: i64 = conn
        .query_row("SELECT COUNT(*) FROM sections", [], |r| r.get(0))
        .unwrap();
    assert_eq!(remaining_sections, 0);

    let fts_after_nb_del: i64 = conn
        .query_row("SELECT COUNT(*) FROM pages_fts", [], |r| r.get(0))
        .unwrap();
    assert_eq!(fts_after_nb_del, 0);
}

#[test]
fn checkins_task_auto_uniqueness_and_set_null_test() {
    let db = DbState::open_in_memory().expect("open in-memory db");
    let conn = db.conn().expect("lock db");
    let now = now_utc_iso();

    conn.execute(
        "INSERT INTO strategic_goals (id, title, cadence, target_count, created_at, updated_at)
         VALUES (?1, ?2, 'weekly', 3, ?3, ?3)",
        params!["g1", "Finish 3 LeetCode problems/week", &now],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO tasks (id, title, strategic_goal_id, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?4)",
        params!["tk1", "Solve Two Sum", "g1", &now],
    )
    .unwrap();

    // First task_auto succeeds
    conn.execute(
        "INSERT INTO strategic_checkins (id, goal_id, delta, source, task_id, checked_in_at)
         VALUES (?1, ?2, 1, 'task_auto', ?3, ?4)",
        params!["c1", "g1", "tk1", &now],
    )
    .unwrap();

    // Second task_auto for same task_id must fail unique index idx_checkins_task_auto
    let dup_res = conn.execute(
        "INSERT INTO strategic_checkins (id, goal_id, delta, source, task_id, checked_in_at)
         VALUES (?1, ?2, 1, 'task_auto', ?3, ?4)",
        params!["c2", "g1", "tk1", &now],
    );
    assert!(dup_res.is_err(), "duplicate task_auto check-in must fail");

    // Manual check-in referencing the same task_id is still allowed
    conn.execute(
        "INSERT INTO strategic_checkins (id, goal_id, delta, source, task_id, checked_in_at)
         VALUES (?1, ?2, 1, 'manual', ?3, ?4)",
        params!["c3", "g1", "tk1", &now],
    )
    .unwrap();

    // Deleting task sets strategic_checkins.task_id to NULL (ON DELETE SET NULL)
    conn.execute("DELETE FROM tasks WHERE id = 'tk1'", []).unwrap();
    let non_null_task_refs: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM strategic_checkins WHERE task_id IS NOT NULL",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(non_null_task_refs, 0);

    let total_checkins: i64 = conn
        .query_row("SELECT COUNT(*) FROM strategic_checkins", [], |r| r.get(0))
        .unwrap();
    assert_eq!(total_checkins, 2);
}
