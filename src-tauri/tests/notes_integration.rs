use std::path::PathBuf;

use luminaflow_lib::db::DbState;
use luminaflow_lib::error::AppError;
use luminaflow_lib::notes::{
    create_notebook_inner, create_page_inner, create_section_inner, delete_notebook_inner,
    delete_page_inner, delete_section_inner, export_notes_inner, get_page_inner,
    list_all_tags_inner, list_deleted_notes_inner, list_notebooks_inner, list_pages_inner,
    list_sections_inner, permanent_delete_page_inner, rename_tag_inner,
    search_notes_inner, set_page_tags_inner, update_notebook_inner, update_page_inner,
    update_section_inner,
};
use rusqlite::params;

struct TargetTempGuard {
    path: PathBuf,
}

impl TargetTempGuard {
    fn new(prefix: &str) -> Self {
        let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("target")
            .join("test_artifacts")
            .join(format!("{prefix}_{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).expect("create target test artifact dir");
        Self { path: dir }
    }
}

impl Drop for TargetTempGuard {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.path);
    }
}

#[test]
fn notebook_section_page_crud_and_ordering_test() {
    let db = DbState::open_in_memory().expect("open in-memory db");
    let conn = db.conn().expect("lock db");

    // Validation errors on empty titles
    assert!(matches!(
        create_notebook_inner(&conn, "   ".into(), None, None),
        Err(AppError::Validation(_))
    ));

    let nb1 = create_notebook_inner(&conn, "Work".into(), Some("#4F46E5".into()), None)
        .expect("create nb1");
    let nb2 = create_notebook_inner(&conn, "Personal".into(), None, Some("home".into()))
        .expect("create nb2");

    let nbs = list_notebooks_inner(&conn).expect("list notebooks");
    assert_eq!(nbs.len(), 2);
    assert_eq!(nbs[0].id, nb1.id);
    assert_eq!(nbs[0].sort_order, 0);
    assert_eq!(nbs[1].id, nb2.id);
    assert_eq!(nbs[1].sort_order, 1);

    let nb2_updated = update_notebook_inner(
        &conn,
        nb2.id.clone(),
        Some("Personal & Life".into()),
        None,
        None,
        Some(-1),
    )
    .expect("update nb2");
    assert_eq!(nb2_updated.title, "Personal & Life");
    let nbs_reordered = list_notebooks_inner(&conn).expect("list reordered");
    assert_eq!(nbs_reordered[0].id, nb2.id);

    // Sections
    assert!(matches!(
        create_section_inner(&conn, "missing-nb".into(), "S".into(), None),
        Err(AppError::NotFound(_))
    ));
    let sec1 =
        create_section_inner(&conn, nb1.id.clone(), "Architecture".into(), None).expect("sec1");
    let sec2 = create_section_inner(&conn, nb1.id.clone(), "Meetings".into(), Some("#22D3EE".into()))
        .expect("sec2");
    let secs = list_sections_inner(&conn, nb1.id.clone()).expect("list sections");
    assert_eq!(secs.len(), 2);
    assert_eq!(secs[0].id, sec1.id);
    assert_eq!(secs[1].id, sec2.id);

    let sec2_upd = update_section_inner(&conn, sec2.id.clone(), Some("Standups".into()), None, Some(-5))
        .expect("update section");
    assert_eq!(sec2_upd.title, "Standups");
    let secs_reordered = list_sections_inner(&conn, nb1.id.clone()).expect("list sections 2");
    assert_eq!(secs_reordered[0].id, sec2.id);

    // Pages + pinning + sorting
    let p1 = create_page_inner(&conn, sec1.id.clone(), None, Some("First".into()), None, None)
        .expect("p1");
    let p2 = create_page_inner(&conn, sec1.id.clone(), None, Some("Second".into()), None, None)
        .expect("p2");
    assert_eq!(p1.sort_order, 0);
    assert_eq!(p2.sort_order, 1);

    // Pin p2 -> appears first in list_pages
    let p2_pinned = update_page_inner(
        &conn,
        p2.id.clone(),
        None,
        None,
        None,
        None,
        Some(true),
        None,
    )
    .expect("pin p2");
    assert!(p2_pinned.is_pinned);

    let pages = list_pages_inner(&conn, sec1.id.clone()).expect("list pages");
    assert_eq!(pages[0].id, p2.id);
    assert_eq!(pages[1].id, p1.id);

    // Validation on malformed JSON
    assert!(matches!(
        create_page_inner(
            &conn,
            sec1.id.clone(),
            None,
            Some("Bad JSON".into()),
            Some("{not valid json".into()),
            None
        ),
        Err(AppError::Validation(_))
    ));

    // NotFound checks
    assert!(matches!(
        get_page_inner(&conn, "nope".into()),
        Err(AppError::NotFound(_))
    ));
    assert!(matches!(
        delete_notebook_inner(&conn, "nope".into()),
        Err(AppError::NotFound(_))
    ));
}

#[test]
fn page_hierarchy_cycle_and_cross_section_prevention_test() {
    let db = DbState::open_in_memory().expect("open in-memory db");
    let conn = db.conn().expect("lock db");

    let nb = create_notebook_inner(&conn, "NB".into(), None, None).expect("nb");
    let sec_a = create_section_inner(&conn, nb.id.clone(), "Sec A".into(), None).expect("sec_a");
    let sec_b = create_section_inner(&conn, nb.id.clone(), "Sec B".into(), None).expect("sec_b");

    let p1 = create_page_inner(&conn, sec_a.id.clone(), None, Some("P1".into()), None, None)
        .expect("p1");
    let p2 = create_page_inner(
        &conn,
        sec_a.id.clone(),
        Some(p1.id.clone()),
        Some("P2".into()),
        None,
        None,
    )
    .expect("p2");
    let p3 = create_page_inner(
        &conn,
        sec_a.id.clone(),
        Some(p2.id.clone()),
        Some("P3".into()),
        None,
        None,
    )
    .expect("p3");

    let other_sec_page =
        create_page_inner(&conn, sec_b.id.clone(), None, Some("Other".into()), None, None)
            .expect("other");

    // Cross-section parent on create
    assert!(matches!(
        create_page_inner(
            &conn,
            sec_a.id.clone(),
            Some(other_sec_page.id.clone()),
            Some("Cross".into()),
            None,
            None
        ),
        Err(AppError::Validation(_))
    ));

    // Self-parenting
    assert!(matches!(
        update_page_inner(
            &conn,
            p1.id.clone(),
            None,
            None,
            None,
            Some(Some(p1.id.clone())),
            None,
            None
        ),
        Err(AppError::Validation(_))
    ));

    // 2-node cycle: move p1 under p2
    assert!(matches!(
        update_page_inner(
            &conn,
            p1.id.clone(),
            None,
            None,
            None,
            Some(Some(p2.id.clone())),
            None,
            None
        ),
        Err(AppError::Validation(_))
    ));

    // 3-node cycle: move p1 under p3
    assert!(matches!(
        update_page_inner(
            &conn,
            p1.id.clone(),
            None,
            None,
            None,
            Some(Some(p3.id.clone())),
            None,
            None
        ),
        Err(AppError::Validation(_))
    ));

    // Cross-section parent on update
    assert!(matches!(
        update_page_inner(
            &conn,
            p2.id.clone(),
            None,
            None,
            None,
            Some(Some(other_sec_page.id.clone())),
            None,
            None
        ),
        Err(AppError::Validation(_))
    ));

    // Promote subpage p3 back to root
    let promoted = update_page_inner(
        &conn,
        p3.id.clone(),
        None,
        None,
        None,
        Some(None),
        None,
        None,
    )
    .expect("promote p3 to root");
    assert_eq!(promoted.parent_page_id, None);
}

#[test]
fn cascade_delete_with_tags_and_fts_cleanup_test() {
    let db = DbState::open_in_memory().expect("open in-memory db");
    let conn = db.conn().expect("lock db");

    let nb = create_notebook_inner(&conn, "NB".into(), None, None).expect("nb");
    let sec1 = create_section_inner(&conn, nb.id.clone(), "Sec1".into(), None).expect("sec1");
    let sec2 = create_section_inner(&conn, nb.id.clone(), "Sec2".into(), None).expect("sec2");

    // 3-level subpage tree p1 -> p2 -> p3
    let p1 = create_page_inner(
        &conn,
        sec1.id.clone(),
        None,
        Some("RootPage".into()),
        None,
        Some("root body".into()),
    )
    .expect("p1");
    let p2 = create_page_inner(
        &conn,
        sec1.id.clone(),
        Some(p1.id.clone()),
        Some("ChildPage".into()),
        None,
        Some("child body".into()),
    )
    .expect("p2");
    let p3 = create_page_inner(
        &conn,
        sec1.id.clone(),
        Some(p2.id.clone()),
        Some("GrandChildPage".into()),
        None,
        Some("grandchild body".into()),
    )
    .expect("p3");

    set_page_tags_inner(&conn, p1.id.clone(), vec!["rust".into()]).expect("tag p1");
    set_page_tags_inner(&conn, p2.id.clone(), vec!["sqlite".into()]).expect("tag p2");
    set_page_tags_inner(&conn, p3.id.clone(), vec!["fts5".into()]).expect("tag p3");

    // Soft-delete p1 -> cascades deleted_at to p2 and p3, cleans pages_fts
    delete_page_inner(&conn, p1.id.clone()).expect("delete p1");

    let active_pages_left = list_pages_inner(&conn, sec1.id.clone()).expect("list active pages");
    assert_eq!(active_pages_left.len(), 0);

    let trash = list_deleted_notes_inner(&conn).expect("list trash");
    assert_eq!(trash.pages.len(), 1);
    assert_eq!(trash.pages[0].id, p1.id);
    assert_eq!(trash.pages[0].child_count, 1);

    let fts_left: i64 = conn
        .query_row("SELECT COUNT(*) FROM pages_fts", [], |r| r.get(0))
        .expect("count pages_fts");
    assert_eq!(fts_left, 0);

    // Permanent delete p1 -> hard-deletes p1, p2, p3 and cascades page_tags
    permanent_delete_page_inner(&conn, p1.id.clone()).expect("perm delete p1");

    let pages_left: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM pages WHERE section_id = ?1",
            params![&sec1.id],
            |r| r.get(0),
        )
        .expect("count pages");
    assert_eq!(pages_left, 0);

    let pt_left: i64 = conn
        .query_row("SELECT COUNT(*) FROM page_tags", [], |r| r.get(0))
        .expect("count page_tags");
    assert_eq!(pt_left, 0);

    // Create pages in sec1 and sec2, delete section and notebook
    let p4 = create_page_inner(
        &conn,
        sec1.id.clone(),
        None,
        Some("Sec1Page".into()),
        None,
        Some("alpha".into()),
    )
    .expect("p4");
    set_page_tags_inner(&conn, p4.id.clone(), vec!["alpha".into()]).expect("tag p4");
    delete_section_inner(&conn, sec1.id.clone()).expect("delete sec1");

    let fts_after_sec: i64 = conn
        .query_row("SELECT COUNT(*) FROM pages_fts", [], |r| r.get(0))
        .expect("count fts");
    assert_eq!(fts_after_sec, 0);

    let p5 = create_page_inner(
        &conn,
        sec2.id.clone(),
        None,
        Some("Sec2Page".into()),
        None,
        Some("beta".into()),
    )
    .expect("p5");
    set_page_tags_inner(&conn, p5.id.clone(), vec!["beta".into()]).expect("tag p5");

    // Direct tag delete updates pages_fts without leaving stale tag tokens
    conn.execute("DELETE FROM tags WHERE name = 'beta'", [])
        .expect("delete tag");
    let fts_beta = search_notes_inner(&conn, "beta".into(), None, None, None).expect("search beta");
    assert_eq!(fts_beta.len(), 1);
    assert!(fts_beta[0].tags.is_empty());

    delete_notebook_inner(&conn, nb.id.clone()).expect("delete notebook");
    let fts_final: i64 = conn
        .query_row("SELECT COUNT(*) FROM pages_fts", [], |r| r.get(0))
        .expect("count fts final");
    assert_eq!(fts_final, 0);
}

#[test]
fn tags_case_insensitivity_and_rename_fts_trigger_test() {
    let db = DbState::open_in_memory().expect("open in-memory db");
    let conn = db.conn().expect("lock db");

    let nb = create_notebook_inner(&conn, "Tags NB".into(), None, None).expect("nb");
    let sec = create_section_inner(&conn, nb.id.clone(), "Tags Sec".into(), None).expect("sec");
    let p1 = create_page_inner(&conn, sec.id.clone(), None, Some("Page 1".into()), None, None)
        .expect("p1");
    let p2 = create_page_inner(&conn, sec.id.clone(), None, Some("Page 2".into()), None, None)
        .expect("p2");

    // Deduplicate case-insensitively on set_page_tags
    let tags_p1 = set_page_tags_inner(
        &conn,
        p1.id.clone(),
        vec!["Rust".into(), "rust".into(), "  ".into(), "Tauri".into()],
    )
    .expect("set tags p1");
    assert_eq!(tags_p1, vec!["Rust", "Tauri"]);

    // Second page uses lowercase "rust" -> reuses same COLLATE NOCASE tag row
    let tags_p2 = set_page_tags_inner(&conn, p2.id.clone(), vec!["rust".into()]).expect("tags p2");
    assert_eq!(tags_p2, vec!["Rust"]);

    let all_tags = list_all_tags_inner(&conn).expect("list all tags");
    assert_eq!(all_tags.len(), 2);
    let rust_tag = all_tags.iter().find(|t| t.name == "Rust").expect("Rust tag");
    assert_eq!(rust_tag.page_count, 2);

    // Rename tag "Rust" -> "RustLang" -> tags_au trigger updates pages_fts
    let renamed = rename_tag_inner(&conn, rust_tag.id.clone(), "RustLang".into()).expect("rename");
    assert_eq!(renamed.name, "RustLang");

    let match_new =
        search_notes_inner(&conn, "RustLang".into(), None, None, None).expect("search new");
    assert_eq!(match_new.len(), 2);

    let match_old = search_notes_inner(&conn, "Rust".into(), None, None, None).expect("search old");
    // Prefix search "Rust"* still matches "RustLang", so test an unrelated rename to verify old token removal
    let _ = match_old;
    rename_tag_inner(&conn, rust_tag.id.clone(), "ZigLang".into()).expect("rename to ZigLang");
    let after_zig_old =
        search_notes_inner(&conn, "RustLang".into(), None, None, None).expect("old absent");
    assert!(after_zig_old.is_empty());
    let after_zig_new =
        search_notes_inner(&conn, "ZigLang".into(), None, None, None).expect("new present");
    assert_eq!(after_zig_new.len(), 2);

    // Renaming to existing tag name case-insensitively fails validation
    assert!(matches!(
        rename_tag_inner(&conn, rust_tag.id.clone(), "tauri".into()),
        Err(AppError::Validation(_))
    ));
}

#[test]
fn fts5_search_sanitization_and_filtering_test() {
    let db = DbState::open_in_memory().expect("open in-memory db");
    let conn = db.conn().expect("lock db");

    let nb1 = create_notebook_inner(&conn, "Eng".into(), None, None).expect("nb1");
    let sec1 = create_section_inner(&conn, nb1.id.clone(), "Backend".into(), None).expect("sec1");
    let nb2 = create_notebook_inner(&conn, "Personal".into(), None, None).expect("nb2");
    let sec2 = create_section_inner(&conn, nb2.id.clone(), "Journal".into(), None).expect("sec2");

    let p_title = create_page_inner(
        &conn,
        sec1.id.clone(),
        None,
        Some("Quantum Compiler".into()),
        None,
        Some("Notes about C++ and foo:bar syntax".into()),
    )
    .expect("p_title");
    let p_body = create_page_inner(
        &conn,
        sec1.id.clone(),
        None,
        Some("Weekly Log".into()),
        None,
        Some("Discussed Quantum circuits OR logic AND gates NEAR memory".into()),
    )
    .expect("p_body");
    let p_other_nb = create_page_inner(
        &conn,
        sec2.id.clone(),
        None,
        Some("Quantum Reading".into()),
        None,
        Some("Quantum mechanics book".into()),
    )
    .expect("p_other_nb");

    set_page_tags_inner(&conn, p_title.id.clone(), vec!["cpp".into()]).expect("tag p_title");
    set_page_tags_inner(&conn, p_body.id.clone(), vec!["notes".into()]).expect("tag p_body");
    set_page_tags_inner(&conn, p_other_nb.id.clone(), vec!["books".into()]).expect("tag p_other");

    // Hostile / special FTS5 tokens never fail
    for hostile in [
        "",
        "   ",
        "???",
        "+++",
        "*",
        "\"unclosed",
        "C++",
        "foo:bar",
        "OR",
        "AND",
        "NOT",
        "NEAR",
    ] {
        let res = search_notes_inner(&conn, hostile.into(), None, None, None)
            .unwrap_or_else(|e| panic!("query '{hostile}' failed: {e}"));
        if hostile == "C++" || hostile == "foo:bar" {
            assert!(!res.is_empty(), "expected match for '{hostile}'");
        }
    }

    // BM25 ranks title match above body match
    let ranked = search_notes_inner(&conn, "Quantum".into(), Some(nb1.id.clone()), None, None)
        .expect("ranked search");
    assert_eq!(ranked.len(), 2);
    assert_eq!(ranked[0].page_id, p_title.id);
    assert_eq!(ranked[1].page_id, p_body.id);
    assert!(!ranked[0].snippet.is_empty());

    // Tag filter + empty query
    let tag_only =
        search_notes_inner(&conn, "".into(), None, Some("books".into()), None).expect("tag only");
    assert_eq!(tag_only.len(), 1);
    assert_eq!(tag_only[0].page_id, p_other_nb.id);

    // Limit enforcement
    let limited = search_notes_inner(&conn, "Quantum".into(), None, None, Some(1)).expect("limit");
    assert_eq!(limited.len(), 1);
}

#[test]
fn export_json_and_gfm_markdown_test() {
    let db = DbState::open_in_memory().expect("open in-memory db");
    let conn = db.conn().expect("lock db");

    let nb = create_notebook_inner(&conn, "Docs".into(), None, None).expect("nb");
    let sec = create_section_inner(&conn, nb.id.clone(), "Guide".into(), None).expect("sec");

    let rich_doc = serde_json::json!({
        "type": "doc",
        "content": [
            {
                "type": "heading",
                "attrs": { "level": 2 },
                "content": [{ "type": "text", "text": "Overview" }]
            },
            {
                "type": "paragraph",
                "content": [
                    { "type": "text", "text": "Plain " },
                    { "type": "text", "text": "bold", "marks": [{ "type": "bold" }] },
                    { "type": "text", "text": " " },
                    { "type": "text", "text": "italic", "marks": [{ "type": "italic" }] },
                    { "type": "text", "text": " " },
                    { "type": "text", "text": "strike", "marks": [{ "type": "strike" }] },
                    { "type": "text", "text": " " },
                    { "type": "text", "text": "code`x", "marks": [{ "type": "code" }] },
                    { "type": "text", "text": " " },
                    {
                        "type": "text",
                        "text": "link",
                        "marks": [{ "type": "link", "attrs": { "href": "https://example.com" } }]
                    }
                ]
            },
            {
                "type": "taskList",
                "content": [
                    {
                        "type": "taskItem",
                        "attrs": { "checked": false },
                        "content": [
                            { "type": "paragraph", "content": [{ "type": "text", "text": "Top task" }] },
                            {
                                "type": "taskList",
                                "content": [
                                    {
                                        "type": "taskItem",
                                        "attrs": { "checked": true },
                                        "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Done sub" }] }]
                                    }
                                ]
                            }
                        ]
                    }
                ]
            },
            {
                "type": "table",
                "content": [
                    {
                        "type": "tableRow",
                        "content": [
                            { "type": "tableHeader", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Col|A" }] }] },
                            { "type": "tableHeader", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Col B" }] }] }
                        ]
                    },
                    {
                        "type": "tableRow",
                        "content": [
                            { "type": "tableCell", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Line1\nLine2" }] }] },
                            { "type": "tableCell", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "A|B" }] }] }
                        ]
                    }
                ]
            },
            {
                "type": "codeBlock",
                "attrs": { "language": "markdown" },
                "content": [{ "type": "text", "text": "```rust\nfn main() {}\n```" }]
            },
            {
                "type": "callout",
                "attrs": { "variant": "info" },
                "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Info body" }] }]
            },
            {
                "type": "callout",
                "attrs": { "variant": "warning" },
                "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Warn body" }] }]
            },
            {
                "type": "callout",
                "attrs": { "variant": "tip" },
                "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Tip body" }] }]
            },
            {
                "type": "callout",
                "attrs": { "variant": "danger" },
                "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Danger body" }] }]
            },
            {
                "type": "image",
                "attrs": { "src": "https://example.com/a.png", "alt": "diagram" }
            },
            { "type": "horizontalRule" },
            {
                "type": "customFutureBlock",
                "content": [{ "type": "text", "text": "Preserved unknown node" }]
            }
        ]
    });

    let root_page = create_page_inner(
        &conn,
        sec.id.clone(),
        None,
        Some("Rich Page".into()),
        Some(rich_doc.to_string()),
        None,
    )
    .expect("create rich page");
    set_page_tags_inner(&conn, root_page.id.clone(), vec!["spec".into()]).expect("tag root");

    let subpage = create_page_inner(
        &conn,
        sec.id.clone(),
        Some(root_page.id.clone()),
        Some("Sub Details".into()),
        None,
        Some("Child details".into()),
    )
    .expect("create subpage");
    assert_eq!(subpage.parent_page_id.as_deref(), Some(root_page.id.as_str()));

    // Markdown export (page scope includes subpage)
    let md_res = export_notes_inner(
        &conn,
        "page".into(),
        root_page.id.clone(),
        "markdown".into(),
        None,
    )
    .expect("export md");
    let md = &md_res.content;
    assert!(md.contains("# Rich Page"));
    assert!(md.contains("Tags: #spec"));
    assert!(md.contains("## Overview"));
    assert!(md.contains("**bold** *italic* ~~strike~~ ``code`x`` [link](https://example.com)"));
    assert!(md.contains("- [ ] Top task\n  - [x] Done sub"));
    assert!(md.contains("| Col\\|A | Col B |"));
    assert!(md.contains("| Line1<br>Line2 | A\\|B |"));
    assert!(md.contains("````markdown\n```rust\nfn main() {}\n```\n````"));
    assert!(md.contains("> [!NOTE]\n> Info body"));
    assert!(md.contains("> [!WARNING]\n> Warn body"));
    assert!(md.contains("> [!TIP]\n> Tip body"));
    assert!(md.contains("> [!CAUTION]\n> Danger body"));
    assert!(md.contains("![diagram](https://example.com/a.png)"));
    assert!(md.contains("---"));
    assert!(md.contains("Preserved unknown node"));
    assert!(md.contains("## Sub Details"));

    // JSON export (notebook scope)
    let temp = TargetTempGuard::new("export_test");
    let dest_file = temp.path.join("nested").join("notebook.json");
    let json_res = export_notes_inner(
        &conn,
        "notebook".into(),
        nb.id.clone(),
        "json".into(),
        Some(dest_file.to_string_lossy().to_string()),
    )
    .expect("export json");

    assert!(dest_file.exists());
    let written = std::fs::read_to_string(&dest_file).expect("read exported json");
    assert_eq!(written, json_res.content);
    let parsed: serde_json::Value = serde_json::from_str(&written).expect("valid json");
    assert_eq!(parsed["schema_version"], 1);
    assert_eq!(parsed["scope"], "notebook");
    assert_eq!(parsed["notebook"]["sections"][0]["pages"][0]["title"], "Rich Page");
    assert_eq!(
        parsed["notebook"]["sections"][0]["pages"][0]["subpages"][0]["title"],
        "Sub Details"
    );

    // Invalid dest_path returns AppError::Io (directory path as file target)
    let bad_io = export_notes_inner(
        &conn,
        "section".into(),
        sec.id.clone(),
        "markdown".into(),
        Some(temp.path.to_string_lossy().to_string()),
    );
    assert!(matches!(bad_io, Err(AppError::Io(_))));
}
