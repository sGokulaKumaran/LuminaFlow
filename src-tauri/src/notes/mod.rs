pub mod export;

use std::collections::{HashMap, HashSet};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;
use uuid::Uuid;

use crate::db::{now_utc_iso, DbState};
use crate::error::AppError;

pub use export::{export_notes, export_notes_inner};

pub const DEFAULT_PAGE_CONTENT_JSON: &str =
    r#"{"type":"doc","content":[{"type":"paragraph"}]}"#;
pub const DEFAULT_NOTEBOOK_COLOR: &str = "#4F46E5";
pub const DEFAULT_NOTEBOOK_ICON: &str = "book";
pub const DEFAULT_SECTION_COLOR: &str = "#22D3EE";
pub const DEFAULT_TAG_COLOR: &str = "#4F46E5";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct NotebookDto {
    pub id: String,
    pub title: String,
    pub color: String,
    pub icon: String,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SectionDto {
    pub id: String,
    pub notebook_id: String,
    pub title: String,
    pub color: String,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PageSummaryDto {
    pub id: String,
    pub section_id: String,
    pub parent_page_id: Option<String>,
    pub title: String,
    pub sort_order: i64,
    pub is_pinned: bool,
    pub tags: Vec<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PageDetailDto {
    pub id: String,
    pub section_id: String,
    pub parent_page_id: Option<String>,
    pub title: String,
    pub content_json: String,
    pub plain_text: String,
    pub sort_order: i64,
    pub is_pinned: bool,
    pub tags: Vec<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TagDto {
    pub id: String,
    pub name: String,
    pub color: String,
    pub page_count: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct NoteSearchResultDto {
    pub page_id: String,
    pub section_id: String,
    pub notebook_id: String,
    pub notebook_title: String,
    pub section_title: String,
    pub title: String,
    pub snippet: String,
    pub rank: f64,
    pub tags: Vec<String>,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ExportResultDto {
    pub content: String,
    pub saved_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DeletedNotebookItem {
    pub id: String,
    pub title: String,
    pub color: String,
    pub section_count: i64,
    pub page_count: i64,
    pub deleted_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DeletedSectionItem {
    pub id: String,
    pub notebook_id: String,
    pub notebook_title: String,
    pub title: String,
    pub color: String,
    pub page_count: i64,
    pub deleted_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DeletedPageItem {
    pub id: String,
    pub section_id: String,
    pub section_title: String,
    pub notebook_id: String,
    pub notebook_title: String,
    pub parent_page_id: Option<String>,
    pub title: String,
    pub child_count: i64,
    pub deleted_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DeletedNotesDto {
    pub notebooks: Vec<DeletedNotebookItem>,
    pub sections: Vec<DeletedSectionItem>,
    pub pages: Vec<DeletedPageItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PageOrderUpdate {
    pub id: String,
    pub parent_page_id: Option<String>,
    pub sort_order: i64,
}

fn validate_non_empty(value: &str, field: &str) -> Result<String, AppError> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation(format!("{field} cannot be empty")));
    }
    Ok(trimmed.to_string())
}

fn validate_content_json(raw: &str) -> Result<serde_json::Value, AppError> {
    serde_json::from_str::<serde_json::Value>(raw)
        .map_err(|err| AppError::Validation(format!("Invalid content_json: {err}")))
}

pub fn extract_plain_text_from_tiptap(value: &serde_json::Value) -> String {
    fn walk(node: &serde_json::Value, out: &mut String) {
        if let Some(text) = node.get("text").and_then(|t| t.as_str()) {
            out.push_str(text);
        }
        if let Some(node_type) = node.get("type").and_then(|t| t.as_str()) {
            if node_type == "hardBreak" {
                out.push('\n');
            }
        }
        if let Some(children) = node.get("content").and_then(|c| c.as_array()) {
            for (idx, child) in children.iter().enumerate() {
                walk(child, out);
                let child_type = child.get("type").and_then(|t| t.as_str()).unwrap_or("");
                let is_block = matches!(
                    child_type,
                    "paragraph"
                        | "heading"
                        | "blockquote"
                        | "codeBlock"
                        | "callout"
                        | "listItem"
                        | "taskItem"
                        | "tableRow"
                );
                if is_block && idx + 1 < children.len() && !out.ends_with('\n') {
                    out.push('\n');
                }
            }
        }
    }

    if value.get("type").and_then(|t| t.as_str()) == Some("onenote_canvas") {
        let mut parts = Vec::new();
        if let Some(containers) = value.get("containers").and_then(|c| c.as_array()) {
            for container in containers {
                if let Some(doc) = container.get("content") {
                    let mut buf = String::new();
                    walk(doc, &mut buf);
                    let trimmed = buf.trim().to_string();
                    if !trimmed.is_empty() {
                        parts.push(trimmed);
                    }
                }
            }
        }
        return parts.join("\n");
    }

    let mut buf = String::new();
    walk(value, &mut buf);
    buf.trim().to_string()
}

fn ensure_notebook_exists(conn: &Connection, id: &str) -> Result<(), AppError> {
    let exists: Option<String> = conn
        .query_row(
            "SELECT id FROM notebooks WHERE id = ?1 AND deleted_at IS NULL",
            params![id],
            |r| r.get(0),
        )
        .optional()?;
    if exists.is_none() {
        return Err(AppError::NotFound(format!("Notebook '{id}' not found")));
    }
    Ok(())
}

fn ensure_section_exists(conn: &Connection, id: &str) -> Result<(), AppError> {
    let exists: Option<String> = conn
        .query_row(
            "SELECT s.id
             FROM sections s
             JOIN notebooks n ON n.id = s.notebook_id
             WHERE s.id = ?1 AND s.deleted_at IS NULL AND n.deleted_at IS NULL",
            params![id],
            |r| r.get(0),
        )
        .optional()?;
    if exists.is_none() {
        return Err(AppError::NotFound(format!("Section '{id}' not found")));
    }
    Ok(())
}

fn fetch_page_tags(conn: &Connection, page_id: &str) -> Result<Vec<String>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT t.name
         FROM page_tags pt
         JOIN tags t ON t.id = pt.tag_id
         WHERE pt.page_id = ?1
         ORDER BY t.name COLLATE NOCASE ASC",
    )?;
    let rows = stmt.query_map(params![page_id], |row| row.get::<_, String>(0))?;
    let mut tags = Vec::new();
    for tag in rows {
        tags.push(tag?);
    }
    Ok(tags)
}

fn fetch_tags_for_section(
    conn: &Connection,
    section_id: &str,
) -> Result<HashMap<String, Vec<String>>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT pt.page_id, t.name
         FROM page_tags pt
         JOIN tags t ON t.id = pt.tag_id
         JOIN pages p ON p.id = pt.page_id
         WHERE p.section_id = ?1 AND p.deleted_at IS NULL
         ORDER BY t.name COLLATE NOCASE ASC",
    )?;
    let rows = stmt.query_map(params![section_id], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    })?;
    let mut map: HashMap<String, Vec<String>> = HashMap::new();
    for pair in rows {
        let (page_id, tag_name) = pair?;
        map.entry(page_id).or_default().push(tag_name);
    }
    Ok(map)
}

fn fetch_tags_for_page_ids(
    conn: &Connection,
    page_ids: &[String],
) -> Result<HashMap<String, Vec<String>>, AppError> {
    let mut map: HashMap<String, Vec<String>> = HashMap::new();
    if page_ids.is_empty() {
        return Ok(map);
    }
    let placeholders = vec!["?"; page_ids.len()].join(", ");
    let sql = format!(
        "SELECT pt.page_id, t.name
         FROM page_tags pt
         JOIN tags t ON t.id = pt.tag_id
         WHERE pt.page_id IN ({placeholders})
         ORDER BY t.name COLLATE NOCASE ASC"
    );
    let mut stmt = conn.prepare(&sql)?;
    let params_vec: Vec<&dyn rusqlite::ToSql> = page_ids
        .iter()
        .map(|id| id as &dyn rusqlite::ToSql)
        .collect();
    let rows = stmt.query_map(params_vec.as_slice(), |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    })?;
    for pair in rows {
        let (page_id, tag_name) = pair?;
        map.entry(page_id).or_default().push(tag_name);
    }
    Ok(map)
}

// ============================================================================
// Notebooks
// ============================================================================

pub fn list_notebooks_inner(conn: &Connection) -> Result<Vec<NotebookDto>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id, title, color, icon, sort_order, created_at, updated_at
         FROM notebooks
         WHERE deleted_at IS NULL
         ORDER BY sort_order ASC, created_at ASC",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok(NotebookDto {
            id: row.get(0)?,
            title: row.get(1)?,
            color: row.get(2)?,
            icon: row.get(3)?,
            sort_order: row.get(4)?,
            created_at: row.get(5)?,
            updated_at: row.get(6)?,
        })
    })?;
    let mut result = Vec::new();
    for item in rows {
        result.push(item?);
    }
    Ok(result)
}

pub fn create_notebook_inner(
    conn: &Connection,
    title: String,
    color: Option<String>,
    icon: Option<String>,
) -> Result<NotebookDto, AppError> {
    let title = validate_non_empty(&title, "Notebook title")?;
    let color = color
        .map(|c| c.trim().to_string())
        .filter(|c| !c.is_empty())
        .unwrap_or_else(|| DEFAULT_NOTEBOOK_COLOR.to_string());
    let icon = icon
        .map(|i| i.trim().to_string())
        .filter(|i| !i.is_empty())
        .unwrap_or_else(|| DEFAULT_NOTEBOOK_ICON.to_string());
    let next_order: i64 = conn.query_row(
        "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM notebooks WHERE deleted_at IS NULL",
        [],
        |r| r.get(0),
    )?;
    let id = Uuid::new_v4().to_string();
    let now = now_utc_iso();
    conn.execute(
        "INSERT INTO notebooks (id, title, color, icon, sort_order, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![id, title, color, icon, next_order, now, now],
    )?;
    Ok(NotebookDto {
        id,
        title,
        color,
        icon,
        sort_order: next_order,
        created_at: now.clone(),
        updated_at: now,
    })
}

pub fn update_notebook_inner(
    conn: &Connection,
    id: String,
    title: Option<String>,
    color: Option<String>,
    icon: Option<String>,
    sort_order: Option<i64>,
) -> Result<NotebookDto, AppError> {
    let existing = conn
        .query_row(
            "SELECT id, title, color, icon, sort_order, created_at, updated_at
             FROM notebooks WHERE id = ?1",
            params![&id],
            |row| {
                Ok(NotebookDto {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    color: row.get(2)?,
                    icon: row.get(3)?,
                    sort_order: row.get(4)?,
                    created_at: row.get(5)?,
                    updated_at: row.get(6)?,
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Notebook '{id}' not found")))?;

    let next_title = match title {
        Some(t) => validate_non_empty(&t, "Notebook title")?,
        None => existing.title,
    };
    let next_color = match color {
        Some(c) => validate_non_empty(&c, "Notebook color")?,
        None => existing.color,
    };
    let next_icon = match icon {
        Some(i) => validate_non_empty(&i, "Notebook icon")?,
        None => existing.icon,
    };
    let next_order = sort_order.unwrap_or(existing.sort_order);
    let now = now_utc_iso();

    conn.execute(
        "UPDATE notebooks
         SET title = ?2, color = ?3, icon = ?4, sort_order = ?5, updated_at = ?6
         WHERE id = ?1",
        params![&id, &next_title, &next_color, &next_icon, next_order, &now],
    )?;

    Ok(NotebookDto {
        id,
        title: next_title,
        color: next_color,
        icon: next_icon,
        sort_order: next_order,
        created_at: existing.created_at,
        updated_at: now,
    })
}

pub fn delete_notebook_inner(conn: &Connection, id: String) -> Result<(), AppError> {
    let exists: Option<String> = conn
        .query_row(
            "SELECT id FROM notebooks WHERE id = ?1 AND deleted_at IS NULL",
            params![&id],
            |r| r.get(0),
        )
        .optional()?;
    if exists.is_none() {
        return Err(AppError::NotFound(format!("Notebook '{id}' not found")));
    }
    let now = now_utc_iso();
    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "DELETE FROM pages_fts
         WHERE page_id IN (
             SELECT p.id FROM pages p
             JOIN sections s ON s.id = p.section_id
             WHERE s.notebook_id = ?1
         )",
        params![&id],
    )?;
    tx.execute(
        "UPDATE pages SET deleted_at = ?2
         WHERE deleted_at IS NULL
           AND section_id IN (SELECT id FROM sections WHERE notebook_id = ?1)",
        params![&id, &now],
    )?;
    tx.execute(
        "UPDATE sections SET deleted_at = ?2
         WHERE notebook_id = ?1 AND deleted_at IS NULL",
        params![&id, &now],
    )?;
    tx.execute(
        "UPDATE notebooks SET deleted_at = ?2 WHERE id = ?1",
        params![&id, &now],
    )?;
    tx.commit()?;
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub fn list_notebooks(state: State<'_, DbState>) -> Result<Vec<NotebookDto>, AppError> {
    let conn = state.conn()?;
    list_notebooks_inner(&conn)
}

#[tauri::command(rename_all = "snake_case")]
pub fn create_notebook(
    state: State<'_, DbState>,
    title: String,
    color: Option<String>,
    icon: Option<String>,
) -> Result<NotebookDto, AppError> {
    let conn = state.conn()?;
    create_notebook_inner(&conn, title, color, icon)
}

#[tauri::command(rename_all = "snake_case")]
pub fn update_notebook(
    state: State<'_, DbState>,
    id: String,
    title: Option<String>,
    color: Option<String>,
    icon: Option<String>,
    sort_order: Option<i64>,
) -> Result<NotebookDto, AppError> {
    let conn = state.conn()?;
    update_notebook_inner(&conn, id, title, color, icon, sort_order)
}

#[tauri::command(rename_all = "snake_case")]
pub fn delete_notebook(state: State<'_, DbState>, id: String) -> Result<(), AppError> {
    let conn = state.conn()?;
    delete_notebook_inner(&conn, id)
}

// ============================================================================
// Sections
// ============================================================================

pub fn list_sections_inner(
    conn: &Connection,
    notebook_id: String,
) -> Result<Vec<SectionDto>, AppError> {
    ensure_notebook_exists(conn, &notebook_id)?;
    let mut stmt = conn.prepare(
        "SELECT id, notebook_id, title, color, sort_order, created_at, updated_at
         FROM sections
         WHERE notebook_id = ?1 AND deleted_at IS NULL
         ORDER BY sort_order ASC, created_at ASC",
    )?;
    let rows = stmt.query_map(params![notebook_id], |row| {
        Ok(SectionDto {
            id: row.get(0)?,
            notebook_id: row.get(1)?,
            title: row.get(2)?,
            color: row.get(3)?,
            sort_order: row.get(4)?,
            created_at: row.get(5)?,
            updated_at: row.get(6)?,
        })
    })?;
    let mut result = Vec::new();
    for item in rows {
        result.push(item?);
    }
    Ok(result)
}

pub fn create_section_inner(
    conn: &Connection,
    notebook_id: String,
    title: String,
    color: Option<String>,
) -> Result<SectionDto, AppError> {
    ensure_notebook_exists(conn, &notebook_id)?;
    let title = validate_non_empty(&title, "Section title")?;
    let color = color
        .map(|c| c.trim().to_string())
        .filter(|c| !c.is_empty())
        .unwrap_or_else(|| DEFAULT_SECTION_COLOR.to_string());
    let next_order: i64 = conn.query_row(
        "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM sections WHERE notebook_id = ?1 AND deleted_at IS NULL",
        params![&notebook_id],
        |r| r.get(0),
    )?;
    let id = Uuid::new_v4().to_string();
    let now = now_utc_iso();
    conn.execute(
        "INSERT INTO sections (id, notebook_id, title, color, sort_order, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![id, notebook_id, title, color, next_order, now, now],
    )?;
    Ok(SectionDto {
        id,
        notebook_id,
        title,
        color,
        sort_order: next_order,
        created_at: now.clone(),
        updated_at: now,
    })
}

pub fn update_section_inner(
    conn: &Connection,
    id: String,
    title: Option<String>,
    color: Option<String>,
    sort_order: Option<i64>,
) -> Result<SectionDto, AppError> {
    let existing = conn
        .query_row(
            "SELECT id, notebook_id, title, color, sort_order, created_at, updated_at
             FROM sections WHERE id = ?1",
            params![&id],
            |row| {
                Ok(SectionDto {
                    id: row.get(0)?,
                    notebook_id: row.get(1)?,
                    title: row.get(2)?,
                    color: row.get(3)?,
                    sort_order: row.get(4)?,
                    created_at: row.get(5)?,
                    updated_at: row.get(6)?,
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Section '{id}' not found")))?;

    let next_title = match title {
        Some(t) => validate_non_empty(&t, "Section title")?,
        None => existing.title,
    };
    let next_color = match color {
        Some(c) => validate_non_empty(&c, "Section color")?,
        None => existing.color,
    };
    let next_order = sort_order.unwrap_or(existing.sort_order);
    let now = now_utc_iso();

    conn.execute(
        "UPDATE sections
         SET title = ?2, color = ?3, sort_order = ?4, updated_at = ?5
         WHERE id = ?1",
        params![&id, &next_title, &next_color, next_order, &now],
    )?;

    Ok(SectionDto {
        id,
        notebook_id: existing.notebook_id,
        title: next_title,
        color: next_color,
        sort_order: next_order,
        created_at: existing.created_at,
        updated_at: now,
    })
}

pub fn delete_section_inner(conn: &Connection, id: String) -> Result<(), AppError> {
    let exists: Option<String> = conn
        .query_row(
            "SELECT id FROM sections WHERE id = ?1 AND deleted_at IS NULL",
            params![&id],
            |r| r.get(0),
        )
        .optional()?;
    if exists.is_none() {
        return Err(AppError::NotFound(format!("Section '{id}' not found")));
    }
    let now = now_utc_iso();
    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "DELETE FROM pages_fts
         WHERE page_id IN (SELECT id FROM pages WHERE section_id = ?1)",
        params![&id],
    )?;
    tx.execute(
        "UPDATE pages SET deleted_at = ?2
         WHERE section_id = ?1 AND deleted_at IS NULL",
        params![&id, &now],
    )?;
    tx.execute(
        "UPDATE sections SET deleted_at = ?2 WHERE id = ?1",
        params![&id, &now],
    )?;
    tx.commit()?;
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub fn list_sections(
    state: State<'_, DbState>,
    notebook_id: String,
) -> Result<Vec<SectionDto>, AppError> {
    let conn = state.conn()?;
    list_sections_inner(&conn, notebook_id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn create_section(
    state: State<'_, DbState>,
    notebook_id: String,
    title: String,
    color: Option<String>,
) -> Result<SectionDto, AppError> {
    let conn = state.conn()?;
    create_section_inner(&conn, notebook_id, title, color)
}

#[tauri::command(rename_all = "snake_case")]
pub fn update_section(
    state: State<'_, DbState>,
    id: String,
    title: Option<String>,
    color: Option<String>,
    sort_order: Option<i64>,
) -> Result<SectionDto, AppError> {
    let conn = state.conn()?;
    update_section_inner(&conn, id, title, color, sort_order)
}

#[tauri::command(rename_all = "snake_case")]
pub fn delete_section(state: State<'_, DbState>, id: String) -> Result<(), AppError> {
    let conn = state.conn()?;
    delete_section_inner(&conn, id)
}

// ============================================================================
// Pages & Subpages
// ============================================================================

pub fn list_pages_inner(
    conn: &Connection,
    section_id: String,
) -> Result<Vec<PageSummaryDto>, AppError> {
    ensure_section_exists(conn, &section_id)?;
    let mut tag_map = fetch_tags_for_section(conn, &section_id)?;
    let mut stmt = conn.prepare(
        "SELECT id, section_id, parent_page_id, title, sort_order, is_pinned, created_at, updated_at
         FROM pages
         WHERE section_id = ?1 AND deleted_at IS NULL
         ORDER BY is_pinned DESC, sort_order ASC, created_at ASC",
    )?;
    let rows = stmt.query_map(params![section_id], |row| {
        let id: String = row.get(0)?;
        let is_pinned_int: i64 = row.get(5)?;
        Ok(PageSummaryDto {
            id,
            section_id: row.get(1)?,
            parent_page_id: row.get(2)?,
            title: row.get(3)?,
            sort_order: row.get(4)?,
            is_pinned: is_pinned_int != 0,
            tags: Vec::new(),
            created_at: row.get(6)?,
            updated_at: row.get(7)?,
        })
    })?;
    let mut pages = Vec::new();
    for item in rows {
        let mut page = item?;
        page.tags = tag_map.remove(&page.id).unwrap_or_default();
        pages.push(page);
    }
    Ok(pages)
}

pub fn get_page_inner(conn: &Connection, id: String) -> Result<PageDetailDto, AppError> {
    let page = conn
        .query_row(
            "SELECT p.id, p.section_id, p.parent_page_id, p.title, p.content_json, p.plain_text,
                    p.sort_order, p.is_pinned, p.created_at, p.updated_at
             FROM pages p
             JOIN sections s ON s.id = p.section_id
             JOIN notebooks n ON n.id = s.notebook_id
             WHERE p.id = ?1 AND p.deleted_at IS NULL AND s.deleted_at IS NULL AND n.deleted_at IS NULL",
            params![&id],
            |row| {
                let is_pinned_int: i64 = row.get(7)?;
                Ok(PageDetailDto {
                    id: row.get(0)?,
                    section_id: row.get(1)?,
                    parent_page_id: row.get(2)?,
                    title: row.get(3)?,
                    content_json: row.get(4)?,
                    plain_text: row.get(5)?,
                    sort_order: row.get(6)?,
                    is_pinned: is_pinned_int != 0,
                    tags: Vec::new(),
                    created_at: row.get(8)?,
                    updated_at: row.get(9)?,
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Page '{id}' not found")))?;

    let tags = fetch_page_tags(conn, &page.id)?;
    Ok(PageDetailDto { tags, ..page })
}

pub fn create_page_inner(
    conn: &Connection,
    section_id: String,
    parent_page_id: Option<String>,
    title: Option<String>,
    content_json: Option<String>,
    plain_text: Option<String>,
) -> Result<PageDetailDto, AppError> {
    ensure_section_exists(conn, &section_id)?;

    let normalized_parent = parent_page_id
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty());

    if let Some(ref pid) = normalized_parent {
        let parent_section: Option<String> = conn
            .query_row(
                "SELECT section_id FROM pages WHERE id = ?1 AND deleted_at IS NULL",
                params![pid],
                |r| r.get(0),
            )
            .optional()?;
        match parent_section {
            None => {
                return Err(AppError::NotFound(format!(
                    "Parent page '{pid}' not found"
                )))
            }
            Some(sec) if sec != section_id => {
                return Err(AppError::Validation(
                    "Parent page must belong to the same section".to_string(),
                ));
            }
            Some(_) => {
                if page_depth(conn, pid)? >= 2 {
                    return Err(AppError::Validation(
                        "Maximum subpage nesting depth (2 levels) reached".to_string(),
                    ));
                }
            }
        }
    }

    let final_title = title
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty())
        .unwrap_or_else(|| "Untitled Page".to_string());

    let final_content_json = content_json
        .filter(|c| !c.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_PAGE_CONTENT_JSON.to_string());
    let parsed_json = validate_content_json(&final_content_json)?;

    let final_plain_text = match plain_text {
        Some(pt) => pt,
        None => extract_plain_text_from_tiptap(&parsed_json),
    };

    let next_order: i64 = conn.query_row(
        "SELECT COALESCE(MAX(sort_order), -1) + 1
         FROM pages
         WHERE section_id = ?1 AND parent_page_id IS ?2 AND deleted_at IS NULL",
        params![&section_id, &normalized_parent],
        |r| r.get(0),
    )?;

    let id = Uuid::new_v4().to_string();
    let now = now_utc_iso();
    conn.execute(
        "INSERT INTO pages (
            id, section_id, parent_page_id, title, content_json, plain_text,
            sort_order, is_pinned, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, ?8, ?9)",
        params![
            id,
            section_id,
            normalized_parent,
            final_title,
            final_content_json,
            final_plain_text,
            next_order,
            now,
            now
        ],
    )?;

    Ok(PageDetailDto {
        id,
        section_id,
        parent_page_id: normalized_parent,
        title: final_title,
        content_json: final_content_json,
        plain_text: final_plain_text,
        sort_order: next_order,
        is_pinned: false,
        tags: Vec::new(),
        created_at: now.clone(),
        updated_at: now,
    })
}

fn page_depth(conn: &Connection, page_id: &str) -> Result<usize, AppError> {
    let mut depth = 0usize;
    let mut cursor: Option<String> = conn
        .query_row(
            "SELECT parent_page_id FROM pages WHERE id = ?1 AND deleted_at IS NULL",
            params![page_id],
            |r| r.get(0),
        )
        .optional()?
        .flatten();
    while let Some(pid) = cursor {
        depth += 1;
        if depth > 100 {
            break;
        }
        cursor = conn
            .query_row(
                "SELECT parent_page_id FROM pages WHERE id = ?1 AND deleted_at IS NULL",
                params![&pid],
                |r| r.get(0),
            )
            .optional()?
            .flatten();
    }
    Ok(depth)
}

fn max_subtree_height(conn: &Connection, page_id: &str) -> Result<usize, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id FROM pages WHERE parent_page_id = ?1 AND deleted_at IS NULL",
    )?;
    let children: Vec<String> = stmt
        .query_map(params![page_id], |r| r.get(0))?
        .collect::<Result<Vec<_>, _>>()?;
    let mut max_h = 0usize;
    for child in children {
        let h = 1 + max_subtree_height(conn, &child)?;
        if h > max_h {
            max_h = h;
        }
    }
    Ok(max_h)
}

fn collect_page_descendants(
    conn: &Connection,
    root_id: &str,
    include_deleted: bool,
) -> Result<Vec<String>, AppError> {
    let mut all = vec![root_id.to_string()];
    let mut idx = 0usize;
    let sql = if include_deleted {
        "SELECT id FROM pages WHERE parent_page_id = ?1"
    } else {
        "SELECT id FROM pages WHERE parent_page_id = ?1 AND deleted_at IS NULL"
    };
    let mut stmt = conn.prepare(sql)?;
    while idx < all.len() {
        let current = all[idx].clone();
        let rows = stmt.query_map(params![&current], |r| r.get::<_, String>(0))?;
        for row in rows {
            all.push(row?);
        }
        idx += 1;
    }
    Ok(all)
}

fn verify_parent_reassignment(
    conn: &Connection,
    page_id: &str,
    page_section_id: &str,
    new_parent_id: &str,
) -> Result<(), AppError> {
    if new_parent_id == page_id {
        return Err(AppError::Validation(
            "Page cannot be its own parent".to_string(),
        ));
    }

    let parent_row: Option<(String, Option<String>)> = conn
        .query_row(
            "SELECT section_id, parent_page_id FROM pages WHERE id = ?1 AND deleted_at IS NULL",
            params![new_parent_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;

    let (parent_section, mut cursor) = parent_row
        .ok_or_else(|| AppError::NotFound(format!("Parent page '{new_parent_id}' not found")))?;

    if parent_section != page_section_id {
        return Err(AppError::Validation(
            "Cannot move page under a parent in a different section".to_string(),
        ));
    }

    let mut steps = 0usize;
    while let Some(ancestor_id) = cursor {
        if ancestor_id == page_id {
            return Err(AppError::Validation(
                "Cannot move page under its own descendant (cycle detected)".to_string(),
            ));
        }
        steps += 1;
        if steps > 1000 {
            return Err(AppError::Validation(
                "Page hierarchy depth limit exceeded".to_string(),
            ));
        }
        cursor = conn
            .query_row(
                "SELECT parent_page_id FROM pages WHERE id = ?1 AND deleted_at IS NULL",
                params![&ancestor_id],
                |row| row.get(0),
            )
            .optional()?
            .flatten();
    }

    let parent_d = page_depth(conn, new_parent_id)?;
    let subtree_h = max_subtree_height(conn, page_id)?;
    if parent_d + 1 + subtree_h > 2 {
        return Err(AppError::Validation(
            "Maximum subpage nesting depth (2 levels) reached".to_string(),
        ));
    }

    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn update_page_inner(
    conn: &Connection,
    id: String,
    title: Option<String>,
    content_json: Option<String>,
    plain_text: Option<String>,
    parent_page_id: Option<Option<String>>,
    is_pinned: Option<bool>,
    sort_order: Option<i64>,
) -> Result<PageDetailDto, AppError> {
    let existing = get_page_inner(conn, id.clone())?;

    let next_title = match title {
        Some(t) => validate_non_empty(&t, "Page title")?,
        None => existing.title,
    };

    let (next_content_json, parsed_content) = match content_json {
        Some(raw) => {
            let parsed = validate_content_json(&raw)?;
            (raw, Some(parsed))
        }
        None => (existing.content_json, None),
    };

    let next_plain_text = match plain_text {
        Some(pt) => pt,
        None => match parsed_content {
            Some(ref parsed) => extract_plain_text_from_tiptap(parsed),
            None => existing.plain_text,
        },
    };

    let next_parent = match parent_page_id {
        None => existing.parent_page_id,
        Some(None) => None,
        Some(Some(raw_pid)) => {
            let trimmed = raw_pid.trim();
            if trimmed.is_empty() {
                None
            } else {
                verify_parent_reassignment(conn, &id, &existing.section_id, trimmed)?;
                Some(trimmed.to_string())
            }
        }
    };

    let next_pinned = is_pinned.unwrap_or(existing.is_pinned);
    let next_order = sort_order.unwrap_or(existing.sort_order);
    let now = now_utc_iso();

    conn.execute(
        "UPDATE pages
         SET title = ?2,
             content_json = ?3,
             plain_text = ?4,
             parent_page_id = ?5,
             is_pinned = ?6,
             sort_order = ?7,
             updated_at = ?8
         WHERE id = ?1",
        params![
            &id,
            &next_title,
            &next_content_json,
            &next_plain_text,
            &next_parent,
            if next_pinned { 1 } else { 0 },
            next_order,
            &now
        ],
    )?;

    Ok(PageDetailDto {
        id,
        section_id: existing.section_id,
        parent_page_id: next_parent,
        title: next_title,
        content_json: next_content_json,
        plain_text: next_plain_text,
        sort_order: next_order,
        is_pinned: next_pinned,
        tags: existing.tags,
        created_at: existing.created_at,
        updated_at: now,
    })
}

pub fn delete_page_inner(conn: &Connection, id: String) -> Result<(), AppError> {
    let exists: Option<String> = conn
        .query_row(
            "SELECT id FROM pages WHERE id = ?1 AND deleted_at IS NULL",
            params![&id],
            |r| r.get(0),
        )
        .optional()?;
    if exists.is_none() {
        return Err(AppError::NotFound(format!("Page '{id}' not found")));
    }

    let ids = collect_page_descendants(conn, &id, false)?;
    let now = now_utc_iso();
    let tx = conn.unchecked_transaction()?;
    for pid in &ids {
        tx.execute("DELETE FROM pages_fts WHERE page_id = ?1", params![pid])?;
        tx.execute(
            "UPDATE pages SET deleted_at = ?2 WHERE id = ?1 AND deleted_at IS NULL",
            params![pid, &now],
        )?;
    }
    tx.commit()?;
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub fn list_pages(
    state: State<'_, DbState>,
    section_id: String,
) -> Result<Vec<PageSummaryDto>, AppError> {
    let conn = state.conn()?;
    list_pages_inner(&conn, section_id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn get_page(state: State<'_, DbState>, id: String) -> Result<PageDetailDto, AppError> {
    let conn = state.conn()?;
    get_page_inner(&conn, id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn create_page(
    state: State<'_, DbState>,
    section_id: String,
    parent_page_id: Option<String>,
    title: Option<String>,
    content_json: Option<String>,
    plain_text: Option<String>,
) -> Result<PageDetailDto, AppError> {
    let conn = state.conn()?;
    create_page_inner(
        &conn,
        section_id,
        parent_page_id,
        title,
        content_json,
        plain_text,
    )
}

#[allow(clippy::too_many_arguments)]
#[tauri::command(rename_all = "snake_case")]
pub fn update_page(
    state: State<'_, DbState>,
    id: String,
    title: Option<String>,
    content_json: Option<String>,
    plain_text: Option<String>,
    parent_page_id: Option<String>,
    is_pinned: Option<bool>,
    sort_order: Option<i64>,
    clear_parent: Option<bool>,
) -> Result<PageDetailDto, AppError> {
    let conn = state.conn()?;
    let resolved_parent = if clear_parent.unwrap_or(false) {
        Some(None)
    } else {
        match parent_page_id {
            None => None,
            Some(ref s) if s.trim().is_empty() => Some(None),
            Some(s) => Some(Some(s)),
        }
    };
    update_page_inner(
        &conn,
        id,
        title,
        content_json,
        plain_text,
        resolved_parent,
        is_pinned,
        sort_order,
    )
}

#[tauri::command(rename_all = "snake_case")]
pub fn delete_page(state: State<'_, DbState>, id: String) -> Result<(), AppError> {
    let conn = state.conn()?;
    delete_page_inner(&conn, id)
}

// ============================================================================
// Tags
// ============================================================================

pub fn set_page_tags_inner(
    conn: &Connection,
    page_id: String,
    tags: Vec<String>,
) -> Result<Vec<String>, AppError> {
    let page_exists: Option<String> = conn
        .query_row("SELECT id FROM pages WHERE id = ?1", params![&page_id], |r| {
            r.get(0)
        })
        .optional()?;
    if page_exists.is_none() {
        return Err(AppError::NotFound(format!("Page '{page_id}' not found")));
    }

    let mut seen = HashSet::new();
    let mut normalized_tags = Vec::new();
    for raw in tags {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        let lower = trimmed.to_lowercase();
        if seen.insert(lower) {
            normalized_tags.push(trimmed.to_string());
        }
    }

    let now = now_utc_iso();
    let tx = conn.unchecked_transaction()?;

    tx.execute(
        "DELETE FROM page_tags WHERE page_id = ?1",
        params![&page_id],
    )?;

    for tag_name in &normalized_tags {
        let existing_id: Option<String> = tx
            .query_row(
                "SELECT id FROM tags WHERE name = ?1",
                params![tag_name],
                |r| r.get(0),
            )
            .optional()?;
        let tag_id = match existing_id {
            Some(id) => id,
            None => {
                let new_id = Uuid::new_v4().to_string();
                tx.execute(
                    "INSERT INTO tags (id, name, color, created_at) VALUES (?1, ?2, ?3, ?4)",
                    params![&new_id, tag_name, DEFAULT_TAG_COLOR, &now],
                )?;
                new_id
            }
        };
        tx.execute(
            "INSERT OR IGNORE INTO page_tags (page_id, tag_id) VALUES (?1, ?2)",
            params![&page_id, &tag_id],
        )?;
    }

    tx.commit()?;
    fetch_page_tags(conn, &page_id)
}

pub fn list_all_tags_inner(conn: &Connection) -> Result<Vec<TagDto>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT t.id, t.name, t.color,
                COUNT(CASE
                    WHEN p.id IS NOT NULL AND p.deleted_at IS NULL
                         AND s.deleted_at IS NULL AND n.deleted_at IS NULL
                    THEN 1
                END) AS page_count,
                t.created_at
         FROM tags t
         LEFT JOIN page_tags pt ON pt.tag_id = t.id
         LEFT JOIN pages p ON p.id = pt.page_id
         LEFT JOIN sections s ON s.id = p.section_id
         LEFT JOIN notebooks n ON n.id = s.notebook_id
         GROUP BY t.id
         ORDER BY t.name COLLATE NOCASE ASC",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok(TagDto {
            id: row.get(0)?,
            name: row.get(1)?,
            color: row.get(2)?,
            page_count: row.get(3)?,
            created_at: row.get(4)?,
        })
    })?;
    let mut tags = Vec::new();
    for item in rows {
        tags.push(item?);
    }
    Ok(tags)
}

pub fn rename_tag_inner(
    conn: &Connection,
    id: String,
    name: String,
) -> Result<TagDto, AppError> {
    let next_name = validate_non_empty(&name, "Tag name")?;
    let existing: Option<String> = conn
        .query_row("SELECT id FROM tags WHERE id = ?1", params![&id], |r| {
            r.get(0)
        })
        .optional()?;
    if existing.is_none() {
        return Err(AppError::NotFound(format!("Tag '{id}' not found")));
    }

    let conflict: Option<String> = conn
        .query_row(
            "SELECT id FROM tags WHERE name = ?1 AND id != ?2",
            params![&next_name, &id],
            |r| r.get(0),
        )
        .optional()?;
    if conflict.is_some() {
        return Err(AppError::Validation(format!(
            "Tag '{next_name}' already exists"
        )));
    }

    conn.execute(
        "UPDATE tags SET name = ?2 WHERE id = ?1",
        params![&id, &next_name],
    )?;

    conn.query_row(
        "SELECT t.id, t.name, t.color, COUNT(pt.page_id) AS page_count, t.created_at
         FROM tags t
         LEFT JOIN page_tags pt ON pt.tag_id = t.id
         WHERE t.id = ?1
         GROUP BY t.id",
        params![&id],
        |row| {
            Ok(TagDto {
                id: row.get(0)?,
                name: row.get(1)?,
                color: row.get(2)?,
                page_count: row.get(3)?,
                created_at: row.get(4)?,
            })
        },
    )
    .map_err(AppError::from)
}

#[tauri::command(rename_all = "snake_case")]
pub fn set_page_tags(
    state: State<'_, DbState>,
    page_id: String,
    tags: Vec<String>,
) -> Result<Vec<String>, AppError> {
    let conn = state.conn()?;
    set_page_tags_inner(&conn, page_id, tags)
}

#[tauri::command(rename_all = "snake_case")]
pub fn list_all_tags(state: State<'_, DbState>) -> Result<Vec<TagDto>, AppError> {
    let conn = state.conn()?;
    list_all_tags_inner(&conn)
}

#[tauri::command(rename_all = "snake_case")]
pub fn rename_tag(
    state: State<'_, DbState>,
    id: String,
    name: String,
) -> Result<TagDto, AppError> {
    let conn = state.conn()?;
    rename_tag_inner(&conn, id, name)
}

// ============================================================================
// FTS5 Full-Text Search
// ============================================================================

pub fn sanitize_fts5_query(raw: &str) -> Option<String> {
    let mut terms = Vec::new();
    for token in raw.split_whitespace() {
        let trimmed = token.trim();
        if !trimmed.chars().any(|c| c.is_alphanumeric()) {
            continue;
        }
        let base = trimmed.trim_end_matches('*');
        if !base.chars().any(|c| c.is_alphanumeric()) {
            continue;
        }
        let escaped = base.replace('"', "\"\"");
        terms.push(format!("\"{escaped}\"*"));
    }
    if terms.is_empty() {
        None
    } else {
        Some(terms.join(" "))
    }
}

fn preview_snippet(plain_text: &str, title: &str) -> String {
    let source = if plain_text.trim().is_empty() {
        title.trim()
    } else {
        plain_text.trim()
    };
    let mut out = String::new();
    for (idx, ch) in source.chars().enumerate() {
        if idx >= 160 {
            out.push_str("...");
            break;
        }
        out.push(ch);
    }
    out
}

pub fn search_notes_inner(
    conn: &Connection,
    query: String,
    notebook_id: Option<String>,
    tag: Option<String>,
    limit: Option<usize>,
) -> Result<Vec<NoteSearchResultDto>, AppError> {
    let normalized_notebook = notebook_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let normalized_tag = tag.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    let limit = limit.unwrap_or(20).clamp(1, 100) as i64;

    let sanitized = sanitize_fts5_query(&query);

    let mut results = Vec::new();

    match sanitized {
        None => {
            if normalized_notebook.is_none() && normalized_tag.is_none() {
                return Ok(Vec::new());
            }
            let mut stmt = conn.prepare(
                "SELECT p.id, p.section_id, s.notebook_id, n.title, s.title, p.title,
                        p.plain_text, p.updated_at
                 FROM pages p
                 JOIN sections s ON s.id = p.section_id
                 JOIN notebooks n ON n.id = s.notebook_id
                 WHERE p.deleted_at IS NULL
                   AND s.deleted_at IS NULL
                   AND n.deleted_at IS NULL
                   AND (?1 IS NULL OR s.notebook_id = ?1)
                   AND (?2 IS NULL OR EXISTS (
                       SELECT 1 FROM page_tags pt
                       JOIN tags t ON t.id = pt.tag_id
                       WHERE pt.page_id = p.id AND t.name = ?2
                   ))
                 ORDER BY p.updated_at DESC
                 LIMIT ?3",
            )?;
            let rows = stmt.query_map(
                params![normalized_notebook, normalized_tag, limit],
                |row| {
                    let title: String = row.get(5)?;
                    let plain_text: String = row.get(6)?;
                    Ok(NoteSearchResultDto {
                        page_id: row.get(0)?,
                        section_id: row.get(1)?,
                        notebook_id: row.get(2)?,
                        notebook_title: row.get(3)?,
                        section_title: row.get(4)?,
                        snippet: preview_snippet(&plain_text, &title),
                        title,
                        rank: 0.0,
                        tags: Vec::new(),
                        updated_at: row.get(7)?,
                    })
                },
            )?;
            for item in rows {
                results.push(item?);
            }
        }
        Some(fts_query) => {
            let mut stmt = conn.prepare(
                "SELECT p.id, p.section_id, s.notebook_id, n.title, s.title, p.title,
                        snippet(pages_fts, -1, '[', ']', '...', 16) AS snippet,
                        bm25(pages_fts, 0.0, 5.0, 1.0, 3.0) AS rank,
                        p.plain_text,
                        p.updated_at
                 FROM pages_fts
                 JOIN pages p ON p.id = pages_fts.page_id
                 JOIN sections s ON s.id = p.section_id
                 JOIN notebooks n ON n.id = s.notebook_id
                 WHERE pages_fts MATCH ?1
                   AND p.deleted_at IS NULL
                   AND s.deleted_at IS NULL
                   AND n.deleted_at IS NULL
                   AND (?2 IS NULL OR s.notebook_id = ?2)
                   AND (?3 IS NULL OR EXISTS (
                       SELECT 1 FROM page_tags pt
                       JOIN tags t ON t.id = pt.tag_id
                       WHERE pt.page_id = p.id AND t.name = ?3
                   ))
                 ORDER BY rank ASC, p.updated_at DESC
                 LIMIT ?4",
            )?;
            let rows = stmt.query_map(
                params![fts_query, normalized_notebook, normalized_tag, limit],
                |row| {
                    let title: String = row.get(5)?;
                    let raw_snippet: Option<String> = row.get(6)?;
                    let plain_text: String = row.get(8)?;
                    let snippet = raw_snippet
                        .filter(|s| !s.trim().is_empty())
                        .unwrap_or_else(|| preview_snippet(&plain_text, &title));
                    Ok(NoteSearchResultDto {
                        page_id: row.get(0)?,
                        section_id: row.get(1)?,
                        notebook_id: row.get(2)?,
                        notebook_title: row.get(3)?,
                        section_title: row.get(4)?,
                        title,
                        snippet,
                        rank: row.get(7)?,
                        tags: Vec::new(),
                        updated_at: row.get(9)?,
                    })
                },
            )?;
            for item in rows {
                results.push(item?);
            }
        }
    }

    let page_ids: Vec<String> = results.iter().map(|r| r.page_id.clone()).collect();
    let mut tag_map = fetch_tags_for_page_ids(conn, &page_ids)?;
    for item in &mut results {
        item.tags = tag_map.remove(&item.page_id).unwrap_or_default();
    }

    Ok(results)
}

#[tauri::command(rename_all = "snake_case")]
pub fn search_notes(
    state: State<'_, DbState>,
    query: String,
    notebook_id: Option<String>,
    tag: Option<String>,
    limit: Option<usize>,
) -> Result<Vec<NoteSearchResultDto>, AppError> {
    let conn = state.conn()?;
    search_notes_inner(&conn, query, notebook_id, tag, limit)
}

// ============================================================================
// Deleted Notes (Soft-Delete Trash) & Reordering
// ============================================================================

fn reindex_page_fts(conn: &Connection, page_id: &str) -> Result<(), AppError> {
    conn.execute("DELETE FROM pages_fts WHERE page_id = ?1", params![page_id])?;
    conn.execute(
        "INSERT INTO pages_fts(page_id, title, plain_text, tags_text)
         SELECT p.id, p.title, p.plain_text,
                COALESCE((SELECT GROUP_CONCAT(t.name, ' ')
                          FROM page_tags pt JOIN tags t ON t.id = pt.tag_id
                          WHERE pt.page_id = p.id), '')
         FROM pages p
         WHERE p.id = ?1 AND p.deleted_at IS NULL",
        params![page_id],
    )?;
    Ok(())
}

pub fn list_deleted_notes_inner(conn: &Connection) -> Result<DeletedNotesDto, AppError> {
    let mut nb_stmt = conn.prepare(
        "SELECT n.id, n.title, n.color,
                (SELECT COUNT(*) FROM sections s WHERE s.notebook_id = n.id),
                (SELECT COUNT(*) FROM pages p JOIN sections s ON s.id = p.section_id WHERE s.notebook_id = n.id),
                n.deleted_at
         FROM notebooks n
         WHERE n.deleted_at IS NOT NULL
         ORDER BY n.deleted_at DESC",
    )?;
    let notebooks = nb_stmt
        .query_map([], |row| {
            Ok(DeletedNotebookItem {
                id: row.get(0)?,
                title: row.get(1)?,
                color: row.get(2)?,
                section_count: row.get(3)?,
                page_count: row.get(4)?,
                deleted_at: row.get(5)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;

    let mut sec_stmt = conn.prepare(
        "SELECT s.id, s.notebook_id, n.title, s.title, s.color,
                (SELECT COUNT(*) FROM pages p WHERE p.section_id = s.id),
                s.deleted_at
         FROM sections s
         JOIN notebooks n ON n.id = s.notebook_id
         WHERE s.deleted_at IS NOT NULL AND n.deleted_at IS NULL
         ORDER BY s.deleted_at DESC",
    )?;
    let sections = sec_stmt
        .query_map([], |row| {
            Ok(DeletedSectionItem {
                id: row.get(0)?,
                notebook_id: row.get(1)?,
                notebook_title: row.get(2)?,
                title: row.get(3)?,
                color: row.get(4)?,
                page_count: row.get(5)?,
                deleted_at: row.get(6)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;

    let mut page_stmt = conn.prepare(
        "SELECT p.id, p.section_id, s.title, s.notebook_id, n.title, p.parent_page_id, p.title,
                (SELECT COUNT(*) FROM pages c WHERE c.parent_page_id = p.id),
                p.deleted_at
         FROM pages p
         JOIN sections s ON s.id = p.section_id
         JOIN notebooks n ON n.id = s.notebook_id
         WHERE p.deleted_at IS NOT NULL
           AND s.deleted_at IS NULL
           AND n.deleted_at IS NULL
           AND (p.parent_page_id IS NULL OR EXISTS (
               SELECT 1 FROM pages parent WHERE parent.id = p.parent_page_id AND parent.deleted_at IS NULL
           ))
         ORDER BY p.deleted_at DESC",
    )?;
    let pages = page_stmt
        .query_map([], |row| {
            Ok(DeletedPageItem {
                id: row.get(0)?,
                section_id: row.get(1)?,
                section_title: row.get(2)?,
                notebook_id: row.get(3)?,
                notebook_title: row.get(4)?,
                parent_page_id: row.get(5)?,
                title: row.get(6)?,
                child_count: row.get(7)?,
                deleted_at: row.get(8)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;

    Ok(DeletedNotesDto {
        notebooks,
        sections,
        pages,
    })
}

pub fn restore_notebook_inner(conn: &Connection, id: String) -> Result<(), AppError> {
    let exists: Option<String> = conn
        .query_row(
            "SELECT id FROM notebooks WHERE id = ?1 AND deleted_at IS NOT NULL",
            params![&id],
            |r| r.get(0),
        )
        .optional()?;
    if exists.is_none() {
        return Err(AppError::NotFound(format!(
            "Deleted notebook '{id}' not found"
        )));
    }
    let page_ids: Vec<String> = conn
        .prepare(
            "SELECT p.id FROM pages p
             JOIN sections s ON s.id = p.section_id
             WHERE s.notebook_id = ?1",
        )?
        .query_map(params![&id], |r| r.get(0))?
        .collect::<Result<Vec<_>, _>>()?;

    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "UPDATE notebooks SET deleted_at = NULL WHERE id = ?1",
        params![&id],
    )?;
    tx.execute(
        "UPDATE sections SET deleted_at = NULL WHERE notebook_id = ?1",
        params![&id],
    )?;
    tx.execute(
        "UPDATE pages SET deleted_at = NULL
         WHERE section_id IN (SELECT id FROM sections WHERE notebook_id = ?1)",
        params![&id],
    )?;
    for pid in &page_ids {
        reindex_page_fts(&tx, pid)?;
    }
    tx.commit()?;
    Ok(())
}

pub fn restore_section_inner(conn: &Connection, id: String) -> Result<(), AppError> {
    let notebook_id: Option<String> = conn
        .query_row(
            "SELECT notebook_id FROM sections WHERE id = ?1 AND deleted_at IS NOT NULL",
            params![&id],
            |r| r.get(0),
        )
        .optional()?;
    let notebook_id = notebook_id
        .ok_or_else(|| AppError::NotFound(format!("Deleted section '{id}' not found")))?;

    let page_ids: Vec<String> = conn
        .prepare("SELECT id FROM pages WHERE section_id = ?1")?
        .query_map(params![&id], |r| r.get(0))?
        .collect::<Result<Vec<_>, _>>()?;

    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "UPDATE notebooks SET deleted_at = NULL WHERE id = ?1 AND deleted_at IS NOT NULL",
        params![&notebook_id],
    )?;
    tx.execute(
        "UPDATE sections SET deleted_at = NULL WHERE id = ?1",
        params![&id],
    )?;
    tx.execute(
        "UPDATE pages SET deleted_at = NULL WHERE section_id = ?1",
        params![&id],
    )?;
    for pid in &page_ids {
        reindex_page_fts(&tx, pid)?;
    }
    tx.commit()?;
    Ok(())
}

pub fn restore_page_inner(conn: &Connection, id: String) -> Result<(), AppError> {
    let row: Option<(String, Option<String>)> = conn
        .query_row(
            "SELECT section_id, parent_page_id FROM pages WHERE id = ?1 AND deleted_at IS NOT NULL",
            params![&id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let (section_id, parent_page_id) =
        row.ok_or_else(|| AppError::NotFound(format!("Deleted page '{id}' not found")))?;

    let notebook_id: String = conn.query_row(
        "SELECT notebook_id FROM sections WHERE id = ?1",
        params![&section_id],
        |r| r.get(0),
    )?;

    let parent_deleted = if let Some(ref pid) = parent_page_id {
        conn.query_row(
            "SELECT deleted_at IS NOT NULL FROM pages WHERE id = ?1",
            params![pid],
            |r| r.get::<_, bool>(0),
        )
        .optional()?
        .unwrap_or(true)
    } else {
        false
    };

    let descendants = collect_page_descendants(conn, &id, true)?;
    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "UPDATE notebooks SET deleted_at = NULL WHERE id = ?1 AND deleted_at IS NOT NULL",
        params![&notebook_id],
    )?;
    tx.execute(
        "UPDATE sections SET deleted_at = NULL WHERE id = ?1 AND deleted_at IS NOT NULL",
        params![&section_id],
    )?;
    if parent_deleted {
        tx.execute(
            "UPDATE pages SET parent_page_id = NULL WHERE id = ?1",
            params![&id],
        )?;
    }
    for pid in &descendants {
        tx.execute(
            "UPDATE pages SET deleted_at = NULL WHERE id = ?1",
            params![pid],
        )?;
        reindex_page_fts(&tx, pid)?;
    }
    tx.commit()?;
    Ok(())
}

pub fn permanent_delete_notebook_inner(conn: &Connection, id: String) -> Result<(), AppError> {
    let affected = conn.execute("DELETE FROM notebooks WHERE id = ?1", params![&id])?;
    if affected == 0 {
        return Err(AppError::NotFound(format!("Notebook '{id}' not found")));
    }
    Ok(())
}

pub fn permanent_delete_section_inner(conn: &Connection, id: String) -> Result<(), AppError> {
    let affected = conn.execute("DELETE FROM sections WHERE id = ?1", params![&id])?;
    if affected == 0 {
        return Err(AppError::NotFound(format!("Section '{id}' not found")));
    }
    Ok(())
}

pub fn permanent_delete_page_inner(conn: &Connection, id: String) -> Result<(), AppError> {
    let affected = conn.execute("DELETE FROM pages WHERE id = ?1", params![&id])?;
    if affected == 0 {
        return Err(AppError::NotFound(format!("Page '{id}' not found")));
    }
    Ok(())
}

pub fn empty_deleted_notes_inner(conn: &Connection) -> Result<(), AppError> {
    let tx = conn.unchecked_transaction()?;
    tx.execute("DELETE FROM pages WHERE deleted_at IS NOT NULL", [])?;
    tx.execute("DELETE FROM sections WHERE deleted_at IS NOT NULL", [])?;
    tx.execute("DELETE FROM notebooks WHERE deleted_at IS NOT NULL", [])?;
    tx.commit()?;
    Ok(())
}

pub fn reorder_notebooks_inner(
    conn: &Connection,
    ordered_ids: Vec<String>,
) -> Result<(), AppError> {
    let now = now_utc_iso();
    let tx = conn.unchecked_transaction()?;
    for (idx, id) in ordered_ids.iter().enumerate() {
        tx.execute(
            "UPDATE notebooks SET sort_order = ?2, updated_at = ?3 WHERE id = ?1 AND deleted_at IS NULL",
            params![id, idx as i64, &now],
        )?;
    }
    tx.commit()?;
    Ok(())
}

pub fn reorder_sections_inner(
    conn: &Connection,
    notebook_id: String,
    ordered_ids: Vec<String>,
) -> Result<(), AppError> {
    ensure_notebook_exists(conn, &notebook_id)?;
    let now = now_utc_iso();
    let tx = conn.unchecked_transaction()?;
    for (idx, id) in ordered_ids.iter().enumerate() {
        tx.execute(
            "UPDATE sections SET sort_order = ?3, updated_at = ?4 WHERE id = ?1 AND notebook_id = ?2 AND deleted_at IS NULL",
            params![id, &notebook_id, idx as i64, &now],
        )?;
    }
    tx.commit()?;
    Ok(())
}

pub fn reorder_pages_inner(
    conn: &Connection,
    section_id: String,
    updates: Vec<PageOrderUpdate>,
) -> Result<(), AppError> {
    ensure_section_exists(conn, &section_id)?;
    let now = now_utc_iso();
    let tx = conn.unchecked_transaction()?;
    for item in &updates {
        let normalized_parent = item
            .parent_page_id
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);
        if let Some(ref pid) = normalized_parent {
            verify_parent_reassignment(&tx, &item.id, &section_id, pid)?;
        }
        tx.execute(
            "UPDATE pages
             SET parent_page_id = ?3, sort_order = ?4, updated_at = ?5
             WHERE id = ?1 AND section_id = ?2 AND deleted_at IS NULL",
            params![&item.id, &section_id, &normalized_parent, item.sort_order, &now],
        )?;
    }
    tx.commit()?;
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub fn list_deleted_notes(state: State<'_, DbState>) -> Result<DeletedNotesDto, AppError> {
    let conn = state.conn()?;
    list_deleted_notes_inner(&conn)
}

#[tauri::command(rename_all = "snake_case")]
pub fn restore_notebook(state: State<'_, DbState>, id: String) -> Result<(), AppError> {
    let conn = state.conn()?;
    restore_notebook_inner(&conn, id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn restore_section(state: State<'_, DbState>, id: String) -> Result<(), AppError> {
    let conn = state.conn()?;
    restore_section_inner(&conn, id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn restore_page(state: State<'_, DbState>, id: String) -> Result<(), AppError> {
    let conn = state.conn()?;
    restore_page_inner(&conn, id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn permanent_delete_notebook(state: State<'_, DbState>, id: String) -> Result<(), AppError> {
    let conn = state.conn()?;
    permanent_delete_notebook_inner(&conn, id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn permanent_delete_section(state: State<'_, DbState>, id: String) -> Result<(), AppError> {
    let conn = state.conn()?;
    permanent_delete_section_inner(&conn, id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn permanent_delete_page(state: State<'_, DbState>, id: String) -> Result<(), AppError> {
    let conn = state.conn()?;
    permanent_delete_page_inner(&conn, id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn empty_deleted_notes(state: State<'_, DbState>) -> Result<(), AppError> {
    let conn = state.conn()?;
    empty_deleted_notes_inner(&conn)
}

#[tauri::command(rename_all = "snake_case")]
pub fn reorder_notebooks(
    state: State<'_, DbState>,
    ordered_ids: Vec<String>,
) -> Result<(), AppError> {
    let conn = state.conn()?;
    reorder_notebooks_inner(&conn, ordered_ids)
}

#[tauri::command(rename_all = "snake_case")]
pub fn reorder_sections(
    state: State<'_, DbState>,
    notebook_id: String,
    ordered_ids: Vec<String>,
) -> Result<(), AppError> {
    let conn = state.conn()?;
    reorder_sections_inner(&conn, notebook_id, ordered_ids)
}

#[tauri::command(rename_all = "snake_case")]
pub fn reorder_pages(
    state: State<'_, DbState>,
    section_id: String,
    updates: Vec<PageOrderUpdate>,
) -> Result<(), AppError> {
    let conn = state.conn()?;
    reorder_pages_inner(&conn, section_id, updates)
}

pub fn copy_page_to_section_inner(
    conn: &Connection,
    page_id: String,
    target_section_id: String,
) -> Result<PageDetailDto, AppError> {
    ensure_section_exists(conn, &target_section_id)?;
    let source = get_page_inner(conn, page_id.clone())?;
    let new_title = if source.section_id == target_section_id {
        format!("{} (Copy)", source.title)
    } else {
        source.title.clone()
    };

    let created = create_page_inner(
        conn,
        target_section_id.clone(),
        None,
        Some(new_title),
        Some(source.content_json.clone()),
        Some(source.plain_text.clone()),
    )?;

    if !source.tags.is_empty() {
        let _ = set_page_tags_inner(conn, created.id.clone(), source.tags.clone())?;
    }

    get_page_inner(conn, created.id)
}

pub fn move_page_to_section_inner(
    conn: &Connection,
    page_id: String,
    target_section_id: String,
) -> Result<PageDetailDto, AppError> {
    ensure_section_exists(conn, &target_section_id)?;
    let source = get_page_inner(conn, page_id.clone())?;
    if source.section_id == target_section_id {
        return Ok(source);
    }

    let descendants = collect_page_descendants(conn, &page_id, false)?;
    let next_order: i64 = conn.query_row(
        "SELECT COALESCE(MAX(sort_order), -1) + 1
         FROM pages
         WHERE section_id = ?1 AND parent_page_id IS NULL AND deleted_at IS NULL",
        params![&target_section_id],
        |r| r.get(0),
    )?;
    let now = now_utc_iso();
    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "UPDATE pages
         SET section_id = ?2, parent_page_id = NULL, sort_order = ?3, updated_at = ?4
         WHERE id = ?1",
        params![&page_id, &target_section_id, next_order, &now],
    )?;
    for child_id in descendants.iter().skip(1) {
        tx.execute(
            "UPDATE pages SET section_id = ?2, updated_at = ?3 WHERE id = ?1",
            params![child_id, &target_section_id, &now],
        )?;
    }
    for pid in &descendants {
        reindex_page_fts(&tx, pid)?;
    }
    tx.commit()?;
    get_page_inner(conn, page_id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn copy_page_to_section(
    state: State<'_, DbState>,
    page_id: String,
    target_section_id: String,
) -> Result<PageDetailDto, AppError> {
    let conn = state.conn()?;
    copy_page_to_section_inner(&conn, page_id, target_section_id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn move_page_to_section(
    state: State<'_, DbState>,
    page_id: String,
    target_section_id: String,
) -> Result<PageDetailDto, AppError> {
    let conn = state.conn()?;
    move_page_to_section_inner(&conn, page_id, target_section_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_fts5_handles_special_tokens_safely() {
        assert_eq!(sanitize_fts5_query(""), None);
        assert_eq!(sanitize_fts5_query("   \t\n "), None);
        assert_eq!(sanitize_fts5_query("+++ --- *** \"\" ???"), None);
        assert_eq!(sanitize_fts5_query("C++"), Some("\"C++\"*".to_string()));
        assert_eq!(
            sanitize_fts5_query("foo:bar"),
            Some("\"foo:bar\"*".to_string())
        );
        assert_eq!(
            sanitize_fts5_query("OR AND NOT NEAR"),
            Some("\"OR\"* \"AND\"* \"NOT\"* \"NEAR\"*".to_string())
        );
        assert_eq!(
            sanitize_fts5_query("a\"b* rust"),
            Some("\"a\"\"b\"* \"rust\"*".to_string())
        );
    }

    #[test]
    fn extract_plain_text_walks_nested_tiptap_doc() {
        let doc = serde_json::json!({
            "type": "doc",
            "content": [
                {
                    "type": "heading",
                    "attrs": { "level": 1 },
                    "content": [{ "type": "text", "text": "Title" }]
                },
                {
                    "type": "paragraph",
                    "content": [
                        { "type": "text", "text": "Hello " },
                        { "type": "text", "text": "World", "marks": [{ "type": "bold" }] }
                    ]
                }
            ]
        });
        assert_eq!(extract_plain_text_from_tiptap(&doc), "Title\nHello World");
    }
}
