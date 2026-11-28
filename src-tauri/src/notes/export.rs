use std::collections::HashMap;
use std::path::Path;

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use serde_json::Value;
use tauri::State;

use crate::db::{now_utc_iso, DbState};
use crate::error::AppError;
use crate::notes::{
    get_page_inner, list_pages_inner, list_sections_inner, ExportResultDto, NotebookDto,
    PageDetailDto, SectionDto,
};

#[derive(Debug, Clone, Serialize)]
struct ExportPageNode {
    id: String,
    section_id: String,
    parent_page_id: Option<String>,
    title: String,
    tags: Vec<String>,
    is_pinned: bool,
    sort_order: i64,
    created_at: String,
    updated_at: String,
    content: Value,
    plain_text: String,
    subpages: Vec<ExportPageNode>,
}

#[derive(Debug, Clone, Serialize)]
struct ExportSectionNode {
    id: String,
    notebook_id: String,
    title: String,
    color: String,
    sort_order: i64,
    created_at: String,
    updated_at: String,
    pages: Vec<ExportPageNode>,
}

#[derive(Debug, Clone, Serialize)]
struct ExportNotebookNode {
    id: String,
    title: String,
    color: String,
    icon: String,
    sort_order: i64,
    created_at: String,
    updated_at: String,
    sections: Vec<ExportSectionNode>,
}

#[derive(Debug, Serialize)]
struct JsonExportPayload<T: Serialize> {
    schema_version: u32,
    exported_at: String,
    scope: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    page: Option<T>,
    #[serde(skip_serializing_if = "Option::is_none")]
    section: Option<T>,
    #[serde(skip_serializing_if = "Option::is_none")]
    notebook: Option<T>,
}

fn fetch_notebook(conn: &Connection, id: &str) -> Result<NotebookDto, AppError> {
    conn.query_row(
        "SELECT id, title, color, icon, sort_order, created_at, updated_at
         FROM notebooks WHERE id = ?1 AND deleted_at IS NULL",
        params![id],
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
    .ok_or_else(|| AppError::NotFound(format!("Notebook '{id}' not found")))
}

fn fetch_section(conn: &Connection, id: &str) -> Result<SectionDto, AppError> {
    conn.query_row(
        "SELECT s.id, s.notebook_id, s.title, s.color, s.sort_order, s.created_at, s.updated_at
         FROM sections s
         JOIN notebooks n ON n.id = s.notebook_id
         WHERE s.id = ?1 AND s.deleted_at IS NULL AND n.deleted_at IS NULL",
        params![id],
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
    .ok_or_else(|| AppError::NotFound(format!("Section '{id}' not found")))
}

fn parse_content_or_string(raw: &str) -> Value {
    serde_json::from_str::<Value>(raw).unwrap_or_else(|_| Value::String(raw.to_string()))
}

fn build_page_tree_for_section(
    conn: &Connection,
    section_id: &str,
) -> Result<Vec<ExportPageNode>, AppError> {
    let summaries = list_pages_inner(conn, section_id.to_string())?;
    let mut children_by_parent: HashMap<Option<String>, Vec<PageDetailDto>> = HashMap::new();

    for summary in summaries {
        let detail = get_page_inner(conn, summary.id)?;
        children_by_parent
            .entry(detail.parent_page_id.clone())
            .or_default()
            .push(detail);
    }

    fn build_node(
        detail: PageDetailDto,
        children_by_parent: &mut HashMap<Option<String>, Vec<PageDetailDto>>,
    ) -> ExportPageNode {
        let child_details = children_by_parent
            .remove(&Some(detail.id.clone()))
            .unwrap_or_default();
        let subpages = child_details
            .into_iter()
            .map(|c| build_node(c, children_by_parent))
            .collect();
        ExportPageNode {
            id: detail.id,
            section_id: detail.section_id,
            parent_page_id: detail.parent_page_id,
            title: detail.title,
            tags: detail.tags,
            is_pinned: detail.is_pinned,
            sort_order: detail.sort_order,
            created_at: detail.created_at,
            updated_at: detail.updated_at,
            content: parse_content_or_string(&detail.content_json),
            plain_text: detail.plain_text,
            subpages,
        }
    }

    let roots = children_by_parent.remove(&None).unwrap_or_default();
    Ok(roots
        .into_iter()
        .map(|root| build_node(root, &mut children_by_parent))
        .collect())
}

fn build_export_page_subtree(conn: &Connection, page_id: &str) -> Result<ExportPageNode, AppError> {
    let target = get_page_inner(conn, page_id.to_string())?;
    let summaries = list_pages_inner(conn, target.section_id.clone())?;
    let mut children_by_parent: HashMap<Option<String>, Vec<PageDetailDto>> = HashMap::new();
    for summary in summaries {
        if summary.id == target.id {
            continue;
        }
        let detail = get_page_inner(conn, summary.id)?;
        children_by_parent
            .entry(detail.parent_page_id.clone())
            .or_default()
            .push(detail);
    }

    fn build_node(
        detail: PageDetailDto,
        children_by_parent: &mut HashMap<Option<String>, Vec<PageDetailDto>>,
    ) -> ExportPageNode {
        let child_details = children_by_parent
            .remove(&Some(detail.id.clone()))
            .unwrap_or_default();
        let subpages = child_details
            .into_iter()
            .map(|c| build_node(c, children_by_parent))
            .collect();
        ExportPageNode {
            id: detail.id,
            section_id: detail.section_id,
            parent_page_id: detail.parent_page_id,
            title: detail.title,
            tags: detail.tags,
            is_pinned: detail.is_pinned,
            sort_order: detail.sort_order,
            created_at: detail.created_at,
            updated_at: detail.updated_at,
            content: parse_content_or_string(&detail.content_json),
            plain_text: detail.plain_text,
            subpages,
        }
    }

    Ok(build_node(target, &mut children_by_parent))
}

fn build_export_section(conn: &Connection, section_id: &str) -> Result<ExportSectionNode, AppError> {
    let sec = fetch_section(conn, section_id)?;
    let pages = build_page_tree_for_section(conn, &sec.id)?;
    Ok(ExportSectionNode {
        id: sec.id,
        notebook_id: sec.notebook_id,
        title: sec.title,
        color: sec.color,
        sort_order: sec.sort_order,
        created_at: sec.created_at,
        updated_at: sec.updated_at,
        pages,
    })
}

fn build_export_notebook(
    conn: &Connection,
    notebook_id: &str,
) -> Result<ExportNotebookNode, AppError> {
    let nb = fetch_notebook(conn, notebook_id)?;
    let sections = list_sections_inner(conn, nb.id.clone())?;
    let mut export_sections = Vec::with_capacity(sections.len());
    for sec in sections {
        let pages = build_page_tree_for_section(conn, &sec.id)?;
        export_sections.push(ExportSectionNode {
            id: sec.id,
            notebook_id: sec.notebook_id,
            title: sec.title,
            color: sec.color,
            sort_order: sec.sort_order,
            created_at: sec.created_at,
            updated_at: sec.updated_at,
            pages,
        });
    }
    Ok(ExportNotebookNode {
        id: nb.id,
        title: nb.title,
        color: nb.color,
        icon: nb.icon,
        sort_order: nb.sort_order,
        created_at: nb.created_at,
        updated_at: nb.updated_at,
        sections: export_sections,
    })
}

// ============================================================================
// TipTap JSON -> GFM Markdown Converter
// ============================================================================

fn longest_backtick_run(text: &str) -> usize {
    let mut max_run = 0usize;
    let mut current = 0usize;
    for ch in text.chars() {
        if ch == '`' {
            current += 1;
            if current > max_run {
                max_run = current;
            }
        } else {
            current = 0;
        }
    }
    max_run
}

fn wrap_inline_code(text: &str) -> String {
    let run = longest_backtick_run(text);
    let fence = "`".repeat(run + 1);
    if text.starts_with('`') || text.ends_with('`') {
        format!("{fence} {text} {fence}")
    } else {
        format!("{fence}{text}{fence}")
    }
}

fn collect_raw_text(node: &Value, out: &mut String) {
    if let Some(t) = node.get("text").and_then(|v| v.as_str()) {
        out.push_str(t);
    }
    if node.get("type").and_then(|v| v.as_str()) == Some("hardBreak") {
        out.push('\n');
    }
    if let Some(children) = node.get("content").and_then(|v| v.as_array()) {
        for child in children {
            collect_raw_text(child, out);
        }
    }
}

fn render_text_with_marks(node: &Value) -> String {
    let raw = node.get("text").and_then(|v| v.as_str()).unwrap_or("");
    let marks = match node.get("marks").and_then(|v| v.as_array()) {
        Some(m) => m,
        None => return raw.to_string(),
    };

    let mut has_code = false;
    let mut has_bold = false;
    let mut has_italic = false;
    let mut has_strike = false;
    let mut link_href: Option<(String, Option<String>)> = None;

    for mark in marks {
        match mark.get("type").and_then(|v| v.as_str()) {
            Some("code") => has_code = true,
            Some("bold") => has_bold = true,
            Some("italic") => has_italic = true,
            Some("strike") => has_strike = true,
            Some("link") => {
                let attrs = mark.get("attrs");
                let href = attrs
                    .and_then(|a| a.get("href"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let title = attrs
                    .and_then(|a| a.get("title"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string())
                    .filter(|s| !s.is_empty());
                if !href.is_empty() {
                    link_href = Some((href, title));
                }
            }
            _ => {}
        }
    }

    let mut out = if has_code {
        wrap_inline_code(raw)
    } else {
        raw.to_string()
    };

    if has_strike {
        out = format!("~~{out}~~");
    }
    if has_italic {
        out = format!("*{out}*");
    }
    if has_bold {
        out = format!("**{out}**");
    }
    if let Some((href, title)) = link_href {
        if let Some(t) = title {
            let escaped_title = t.replace('"', "\\\"");
            out = format!("[{out}]({href} \"{escaped_title}\")");
        } else {
            out = format!("[{out}]({href})");
        }
    }

    out
}

fn render_inline_nodes(nodes: &[Value], in_table_cell: bool) -> String {
    let mut out = String::new();
    for node in nodes {
        let node_type = node.get("type").and_then(|v| v.as_str()).unwrap_or("");
        match node_type {
            "text" => out.push_str(&render_text_with_marks(node)),
            "hardBreak" => {
                if in_table_cell {
                    out.push_str("<br>");
                } else {
                    out.push_str("  \n");
                }
            }
            "image" => {
                out.push_str(&render_image(node));
            }
            _ => {
                if let Some(children) = node.get("content").and_then(|v| v.as_array()) {
                    out.push_str(&render_inline_nodes(children, in_table_cell));
                } else if let Some(text) = node.get("text").and_then(|v| v.as_str()) {
                    out.push_str(text);
                }
            }
        }
    }
    out
}

fn render_image(node: &Value) -> String {
    let attrs = node.get("attrs");
    let src = attrs
        .and_then(|a| a.get("src"))
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let alt = attrs
        .and_then(|a| a.get("alt"))
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let title = attrs
        .and_then(|a| a.get("title"))
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty());

    match title {
        Some(t) => format!("![{alt}]({src} \"{}\")", t.replace('"', "\\\"")),
        None => format!("![{alt}]({src})"),
    }
}

fn indent_multiline(text: &str, indent: &str) -> String {
    text.lines()
        .map(|line| {
            if line.is_empty() {
                String::new()
            } else {
                format!("{indent}{line}")
            }
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn render_list_item(item: &Value, prefix: &str, child_indent: &str) -> String {
    let children = item
        .get("content")
        .and_then(|v| v.as_array())
        .map(Vec::as_slice)
        .unwrap_or(&[]);

    if children.is_empty() {
        return prefix.trim_end().to_string();
    }

    let mut lines = Vec::new();
    for (idx, child) in children.iter().enumerate() {
        let rendered = render_block(child);
        if idx == 0 {
            let mut split = rendered.lines();
            if let Some(first_line) = split.next() {
                lines.push(format!("{prefix}{first_line}"));
                for rest in split {
                    if rest.is_empty() {
                        lines.push(String::new());
                    } else {
                        lines.push(format!("{child_indent}{rest}"));
                    }
                }
            } else {
                lines.push(prefix.trim_end().to_string());
            }
        } else if !rendered.is_empty() {
            lines.push(indent_multiline(&rendered, child_indent));
        }
    }
    lines.join("\n")
}

fn render_table(table: &Value) -> String {
    let rows = table
        .get("content")
        .and_then(|v| v.as_array())
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if rows.is_empty() {
        return String::new();
    }

    let mut matrix: Vec<Vec<String>> = Vec::with_capacity(rows.len());
    let mut max_cols = 0usize;

    for row in rows {
        let cells = row
            .get("content")
            .and_then(|v| v.as_array())
            .map(Vec::as_slice)
            .unwrap_or(&[]);
        let mut rendered_row = Vec::with_capacity(cells.len());
        for cell in cells {
            let cell_blocks = cell
                .get("content")
                .and_then(|v| v.as_array())
                .map(Vec::as_slice)
                .unwrap_or(&[]);
            let mut cell_parts = Vec::new();
            for blk in cell_blocks {
                let blk_type = blk.get("type").and_then(|v| v.as_str()).unwrap_or("");
                if blk_type == "paragraph" {
                    let inlines = blk
                        .get("content")
                        .and_then(|v| v.as_array())
                        .map(Vec::as_slice)
                        .unwrap_or(&[]);
                    cell_parts.push(render_inline_nodes(inlines, true));
                } else {
                    cell_parts.push(render_block(blk));
                }
            }
            let raw_cell = cell_parts.join("<br>");
            let sanitized = raw_cell
                .replace("\r\n", "<br>")
                .replace('\n', "<br>")
                .replace('|', "\\|");
            rendered_row.push(sanitized);
        }
        if rendered_row.len() > max_cols {
            max_cols = rendered_row.len();
        }
        matrix.push(rendered_row);
    }

    if max_cols == 0 {
        return String::new();
    }

    for row in &mut matrix {
        while row.len() < max_cols {
            row.push(String::new());
        }
    }

    let mut lines = Vec::with_capacity(matrix.len() + 1);
    let format_row = |cells: &[String]| -> String { format!("| {} |", cells.join(" | ")) };
    lines.push(format_row(&matrix[0]));
    let sep = vec!["---".to_string(); max_cols];
    lines.push(format_row(&sep));
    for row in matrix.iter().skip(1) {
        lines.push(format_row(row));
    }

    lines.join("\n")
}

fn render_callout(node: &Value) -> String {
    let attrs = node.get("attrs");
    let variant = attrs
        .and_then(|a| {
            a.get("variant")
                .or_else(|| a.get("calloutType"))
                .or_else(|| a.get("type"))
        })
        .and_then(|v| v.as_str())
        .unwrap_or("info");

    let tag = match variant {
        "warning" => "[!WARNING]",
        "tip" => "[!TIP]",
        "danger" | "caution" => "[!CAUTION]",
        _ => "[!NOTE]",
    };

    let children = node
        .get("content")
        .and_then(|v| v.as_array())
        .map(Vec::as_slice)
        .unwrap_or(&[]);

    let body = children
        .iter()
        .map(render_block)
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("\n\n");

    let mut lines = vec![format!("> {tag}")];
    if !body.is_empty() {
        for line in body.lines() {
            if line.is_empty() {
                lines.push(">".to_string());
            } else {
                lines.push(format!("> {line}"));
            }
        }
    }
    lines.join("\n")
}

fn render_block(node: &Value) -> String {
    let node_type = node.get("type").and_then(|v| v.as_str()).unwrap_or("");
    match node_type {
        "doc" => {
            let children = node
                .get("content")
                .and_then(|v| v.as_array())
                .map(Vec::as_slice)
                .unwrap_or(&[]);
            children
                .iter()
                .map(render_block)
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
                .join("\n\n")
        }
        "paragraph" => {
            let children = node
                .get("content")
                .and_then(|v| v.as_array())
                .map(Vec::as_slice)
                .unwrap_or(&[]);
            render_inline_nodes(children, false)
        }
        "heading" => {
            let level = node
                .get("attrs")
                .and_then(|a| a.get("level"))
                .and_then(|v| v.as_u64())
                .unwrap_or(1)
                .clamp(1, 6) as usize;
            let children = node
                .get("content")
                .and_then(|v| v.as_array())
                .map(Vec::as_slice)
                .unwrap_or(&[]);
            let inline = render_inline_nodes(children, false);
            format!("{} {inline}", "#".repeat(level))
        }
        "horizontalRule" => "---".to_string(),
        "bulletList" => {
            let items = node
                .get("content")
                .and_then(|v| v.as_array())
                .map(Vec::as_slice)
                .unwrap_or(&[]);
            items
                .iter()
                .map(|item| render_list_item(item, "- ", "  "))
                .collect::<Vec<_>>()
                .join("\n")
        }
        "orderedList" => {
            let start = node
                .get("attrs")
                .and_then(|a| a.get("start"))
                .and_then(|v| v.as_i64())
                .unwrap_or(1)
                .max(1);
            let items = node
                .get("content")
                .and_then(|v| v.as_array())
                .map(Vec::as_slice)
                .unwrap_or(&[]);
            items
                .iter()
                .enumerate()
                .map(|(idx, item)| {
                    let prefix = format!("{}. ", start + idx as i64);
                    let indent = " ".repeat(prefix.len());
                    render_list_item(item, &prefix, &indent)
                })
                .collect::<Vec<_>>()
                .join("\n")
        }
        "taskList" => {
            let items = node
                .get("content")
                .and_then(|v| v.as_array())
                .map(Vec::as_slice)
                .unwrap_or(&[]);
            items
                .iter()
                .map(|item| {
                    let checked = item
                        .get("attrs")
                        .and_then(|a| a.get("checked"))
                        .and_then(|v| v.as_bool())
                        .unwrap_or(false);
                    let prefix = if checked { "- [x] " } else { "- [ ] " };
                    render_list_item(item, prefix, "  ")
                })
                .collect::<Vec<_>>()
                .join("\n")
        }
        "blockquote" => {
            let children = node
                .get("content")
                .and_then(|v| v.as_array())
                .map(Vec::as_slice)
                .unwrap_or(&[]);
            let body = children
                .iter()
                .map(render_block)
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
                .join("\n\n");
            body.lines()
                .map(|line| {
                    if line.is_empty() {
                        ">".to_string()
                    } else {
                        format!("> {line}")
                    }
                })
                .collect::<Vec<_>>()
                .join("\n")
        }
        "codeBlock" => {
            let language = node
                .get("attrs")
                .and_then(|a| a.get("language"))
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let mut raw_code = String::new();
            if let Some(children) = node.get("content").and_then(|v| v.as_array()) {
                for child in children {
                    collect_raw_text(child, &mut raw_code);
                }
            }
            let max_run = longest_backtick_run(&raw_code);
            let fence = "`".repeat((max_run + 1).max(3));
            format!("{fence}{language}\n{raw_code}\n{fence}")
        }
        "callout" => render_callout(node),
        "table" => render_table(node),
        "image" => render_image(node),
        _ => {
            let mut fallback = String::new();
            collect_raw_text(node, &mut fallback);
            fallback
        }
    }
}

pub fn tiptap_json_to_markdown(content_json: &str) -> String {
    match serde_json::from_str::<Value>(content_json) {
        Ok(value) => render_block(&value).trim().to_string(),
        Err(_) => content_json.trim().to_string(),
    }
}

fn render_page_markdown(page: &ExportPageNode, heading_level: usize, out: &mut Vec<String>) {
    let clamped_level = heading_level.clamp(1, 6);
    let mut section_parts = Vec::new();
    section_parts.push(format!("{} {}", "#".repeat(clamped_level), page.title));

    if !page.tags.is_empty() {
        let tag_line = page
            .tags
            .iter()
            .map(|t| format!("#{t}"))
            .collect::<Vec<_>>()
            .join(" ");
        section_parts.push(format!("Tags: {tag_line}"));
    }

    let body = render_block(&page.content).trim().to_string();
    if !body.is_empty() {
        section_parts.push(body);
    }

    out.push(section_parts.join("\n\n"));

    for sub in &page.subpages {
        render_page_markdown(sub, heading_level + 1, out);
    }
}

fn render_section_markdown(
    section: &ExportSectionNode,
    heading_level: usize,
    out: &mut Vec<String>,
) {
    let clamped_level = heading_level.clamp(1, 6);
    out.push(format!("{} {}", "#".repeat(clamped_level), section.title));
    for (idx, page) in section.pages.iter().enumerate() {
        if idx > 0 {
            out.push("---".to_string());
        }
        render_page_markdown(page, heading_level + 1, out);
    }
}

fn write_dest_path(dest_path: Option<String>, content: &str) -> Result<Option<String>, AppError> {
    match dest_path {
        None => Ok(None),
        Some(raw) => {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                return Err(AppError::Validation(
                    "dest_path cannot be empty".to_string(),
                ));
            }
            let path = Path::new(trimmed);
            if let Some(parent) = path.parent() {
                if !parent.as_os_str().is_empty() {
                    std::fs::create_dir_all(parent)?;
                }
            }
            std::fs::write(path, content)?;
            Ok(Some(trimmed.to_string()))
        }
    }
}

pub fn export_notes_inner(
    conn: &Connection,
    scope: String,
    id: String,
    format: String,
    dest_path: Option<String>,
) -> Result<ExportResultDto, AppError> {
    let scope_norm = scope.trim().to_lowercase();
    let format_norm = format.trim().to_lowercase();

    if !matches!(scope_norm.as_str(), "page" | "section" | "notebook") {
        return Err(AppError::Validation(format!(
            "Invalid export scope '{scope}': expected 'page', 'section', or 'notebook'"
        )));
    }
    if !matches!(format_norm.as_str(), "json" | "markdown") {
        return Err(AppError::Validation(format!(
            "Invalid export format '{format}': expected 'json' or 'markdown'"
        )));
    }

    let exported_at = now_utc_iso();
    let content = match (scope_norm.as_str(), format_norm.as_str()) {
        ("page", "json") => {
            let node = build_export_page_subtree(conn, &id)?;
            serde_json::to_string_pretty(&JsonExportPayload {
                schema_version: 1,
                exported_at,
                scope: "page".to_string(),
                page: Some(node),
                section: None,
                notebook: None,
            })?
        }
        ("section", "json") => {
            let node = build_export_section(conn, &id)?;
            serde_json::to_string_pretty(&JsonExportPayload {
                schema_version: 1,
                exported_at,
                scope: "section".to_string(),
                page: None,
                section: Some(node),
                notebook: None,
            })?
        }
        ("notebook", "json") => {
            let node = build_export_notebook(conn, &id)?;
            serde_json::to_string_pretty(&JsonExportPayload {
                schema_version: 1,
                exported_at,
                scope: "notebook".to_string(),
                page: None,
                section: None,
                notebook: Some(node),
            })?
        }
        ("page", "markdown") => {
            let node = build_export_page_subtree(conn, &id)?;
            let mut parts = Vec::new();
            render_page_markdown(&node, 1, &mut parts);
            parts.join("\n\n")
        }
        ("section", "markdown") => {
            let node = build_export_section(conn, &id)?;
            let mut parts = Vec::new();
            render_section_markdown(&node, 1, &mut parts);
            parts.join("\n\n")
        }
        ("notebook", "markdown") => {
            let node = build_export_notebook(conn, &id)?;
            let mut parts = vec![format!("# {}", node.title)];
            for section in &node.sections {
                render_section_markdown(section, 2, &mut parts);
            }
            parts.join("\n\n")
        }
        _ => unreachable!(),
    };

    let saved_path = write_dest_path(dest_path, &content)?;
    Ok(ExportResultDto {
        content,
        saved_path,
    })
}

#[tauri::command(rename_all = "snake_case")]
pub fn export_notes(
    state: State<'_, DbState>,
    scope: String,
    id: String,
    format: String,
    dest_path: Option<String>,
) -> Result<ExportResultDto, AppError> {
    let conn = state.conn()?;
    export_notes_inner(&conn, scope, id, format, dest_path)
}
