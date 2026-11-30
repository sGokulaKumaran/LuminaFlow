//! LuminaFlow built-in AI system prompts, structured JSON-to-Markdown conversion,
//! long-note chunking, action tag repair/fallback, and anti-hallucination guard.

use serde::Deserialize;
use std::collections::HashSet;

pub const LUMINAFLOW_CORE_PROMPT: &str = r#"You are LuminaFlow, the friendly built-in private AI assistant inside the LuminaFlow desktop workspace (Notes, Tactical To-Dos, and Strategic Planning).
Your identity:
- Your name is LuminaFlow. If asked who you are, state clearly that you are LuminaFlow, the private built-in assistant for this app.
- Be natural, warm, and concise in casual chat.
- When asked to structure messy notes or make a plan, use clean Markdown (`## Headings`, concise bullet points with **bold** lead-ins, and `- [ ]` checklists).
- Never invent facts, people, numbers, or tasks that the user did not mention.

Workspace Actions:
ONLY when the user explicitly asks you to create/assign a To-Do task or save/create a Note, append ONE action block on its own line (use plain text without angle brackets):
[[ACTION:CREATE_TODO|title=Buy milk|priority=p2|notes=Evening errand]]
[[ACTION:CREATE_NOTE|title=Study Plan|content=Review chapter 3]]"#;

pub const NOTE_JSON_SYSTEM_PROMPT: &str = r#"You are LuminaFlow's structured note organizer. Output ONLY valid JSON matching {"sections":[{"category":"...","items":[{"task":"...","due":null}]}]}. Preserve every original word, number, time, and item without inventing anything new."#;

pub const NOTE_STRUCTURE_PROMPT: &str = r#"You are LuminaFlow, a strict and faithful note organizer.
Reorganize ONLY the user's text into clean Markdown.
Strict rules:
- Use `##` section headings (e.g. `## Key Notes`, `## Reminders & Checks`, `## Quick Fragments`).
- Use `- ` bullets for notes and `- [ ] ` checkboxes for questions, reminders, or tasks.
- Keep EVERY original word, number, time, and fragment from the user's note.
- NEVER invent, guess, or add any person, number, task, or topic that is not in the user's text.
- If a fragment is short or unclear, keep it verbatim under `## Quick Fragments`.
- Output ONLY the structured Markdown (no intro, no commentary)."#;

pub const NOTE_MEETING_PROMPT: &str = r#"You are LuminaFlow, a strict meeting note organizer.
Reorganize ONLY the user's text into clean Markdown using relevant sections from:
## Summary
## Key Decisions & Discussion
## Action Items
Use `- ` bullets and `- [ ] ` checkboxes for tasks. Omit empty sections.
NEVER invent facts, names, or tasks not present in the user's text. Output ONLY the structured Markdown."#;

pub const NOTE_STUDY_PROMPT: &str = r#"You are LuminaFlow, a strict study note organizer.
Reorganize ONLY the user's text into clean Markdown using relevant sections from:
## Core Concepts
## Key Takeaways
## Review Checklist
Use `- ` bullets and `- [ ] ` checkboxes. Omit empty sections.
NEVER invent facts not present in the user's text. Output ONLY the structured Markdown."#;

pub const NOTE_CHECKLIST_PROMPT: &str = r#"You are LuminaFlow, a strict task extractor.
Turn ONLY the items in the user's text into a clean Markdown checklist under `## High Priority` and `## Tasks` using `- [ ] ` checkboxes.
NEVER invent tasks not mentioned in the user's text. Output ONLY the Markdown checklist."#;

pub fn is_json_structuring_action(action: &str) -> bool {
    matches!(
        action,
        "structure"
            | "structure_meeting"
            | "structure_study"
            | "structure_checklist"
            | "extract_todos"
    )
}

pub fn build_inline_prompt(action: &str, text: &str) -> (&'static str, String) {
    match action {
        // Match the exact LoRA training format (no system message override) so Qwen3.5-0.8B-LuminaFlow-FT
        // emits clean multi-category JSON with due-date extraction.
        "structure" | "structure_meeting" | "structure_study" | "structure_checklist"
        | "extract_todos" => ("", format!("Structure the following input into JSON:\n{text}")),
        "rewrite" => (
            NOTE_STRUCTURE_PROMPT,
            format!("Reorganize ONLY the following note without adding any new facts:\n\n{text}"),
        ),
        "summarize" => (
            LUMINAFLOW_CORE_PROMPT,
            format!("Summarize ONLY the key points below concisely in bullet points:\n\n{text}"),
        ),
        _ => (LUMINAFLOW_CORE_PROMPT, text.to_string()),
    }
}

pub fn build_cloud_inline_prompt(action: &str, text: &str) -> (&'static str, String) {
    match action {
        "structure" | "rewrite" => (
            NOTE_STRUCTURE_PROMPT,
            format!("Reorganize ONLY the following note without adding any new facts:\n\n{text}"),
        ),
        "structure_meeting" => (
            NOTE_MEETING_PROMPT,
            format!("Organize ONLY these meeting notes without adding any new facts:\n\n{text}"),
        ),
        "structure_study" => (
            NOTE_STUDY_PROMPT,
            format!("Organize ONLY these study notes without adding any new facts:\n\n{text}"),
        ),
        "structure_checklist" => (
            NOTE_CHECKLIST_PROMPT,
            format!("Turn ONLY these notes into a checklist without adding new items:\n\n{text}"),
        ),
        "summarize" => (
            LUMINAFLOW_CORE_PROMPT,
            format!("Summarize ONLY the key points below concisely in bullet points:\n\n{text}"),
        ),
        "extract_todos" => (
            NOTE_CHECKLIST_PROMPT,
            format!("Extract ONLY the actionable To-Do items from this text as `- [ ]` checkboxes:\n\n{text}"),
        ),
        _ => (LUMINAFLOW_CORE_PROMPT, text.to_string()),
    }
}

#[derive(Debug, Deserialize)]
struct StructuredJsonDoc {
    #[serde(default)]
    sections: Vec<StructuredJsonSection>,
}

#[derive(Debug, Deserialize)]
struct StructuredJsonSection {
    #[serde(default)]
    category: String,
    #[serde(default)]
    items: Vec<StructuredJsonItem>,
}

#[derive(Debug, Deserialize)]
struct StructuredJsonItem {
    #[serde(default)]
    task: String,
    #[serde(default)]
    due: Option<String>,
}

fn extract_json_object(raw: &str) -> Option<&str> {
    let start = raw.find('{')?;
    let end = raw.rfind('}')?;
    if end >= start {
        Some(&raw[start..=end])
    } else {
        None
    }
}

fn looks_actionable(text: &str) -> bool {
    let lower = text.trim().to_lowercase();
    text.trim().ends_with('?')
        || lower.starts_with("buy ")
        || lower.starts_with("call ")
        || lower.starts_with("fix ")
        || lower.starts_with("check ")
        || lower.starts_with("finish ")
        || lower.starts_with("submit ")
        || lower.starts_with("schedule ")
        || lower.starts_with("review ")
        || lower.starts_with("send ")
        || lower.contains("todo")
        || lower.contains("to-do")
        || lower.contains("remember")
        || lower.contains("need to")
}

/// Converts fine-tuned `{"sections":[{"category":"...","items":[{"task":"...","due":...}]}]}`
/// output into clean Markdown and validates fidelity with `guard_structured_output`.
pub fn structured_json_to_markdown(action: &str, original: &str, raw_candidate: &str) -> String {
    let cleaned = strip_think_tags(raw_candidate);
    let json_slice = extract_json_object(&cleaned).unwrap_or(cleaned.as_str());
    if let Ok(doc) = serde_json::from_str::<StructuredJsonDoc>(json_slice) {
        let force_checkbox = matches!(
            action,
            "structure_checklist" | "extract_todos" | "structure_meeting"
        );
        let mut sections_md: Vec<String> = Vec::new();
        for sec in doc.sections {
            let heading = if sec.category.trim().is_empty() {
                "Notes".to_string()
            } else {
                sec.category.trim().to_string()
            };
            let mut lines: Vec<String> = Vec::new();
            for item in sec.items {
                let task = item.task.trim();
                if task.is_empty() {
                    continue;
                }
                let due = item
                    .due
                    .as_deref()
                    .map(str::trim)
                    .filter(|d| !d.is_empty() && !d.eq_ignore_ascii_case("null"));
                let prefix = if force_checkbox || due.is_some() || looks_actionable(task) {
                    "- [ ]"
                } else {
                    "-"
                };
                if let Some(d) = due {
                    lines.push(format!("{prefix} {task} *(due: {d})*"));
                } else {
                    lines.push(format!("{prefix} {task}"));
                }
            }
            if !lines.is_empty() {
                sections_md.push(format!("## {heading}\n{}", lines.join("\n")));
            }
        }
        if !sections_md.is_empty() {
            let md = sections_md.join("\n\n");
            return guard_structured_output(original, &md);
        }
    }
    guard_structured_output(original, &cleaned)
}

/// Splits long notes along paragraph/line boundaries so each chunk fits inside a 2048-token budget.
pub fn chunk_note_for_budget(text: &str, max_chars: usize) -> Vec<String> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Vec::new();
    }
    if trimmed.len() <= max_chars {
        return vec![trimmed.to_string()];
    }

    let mut chunks: Vec<String> = Vec::new();
    let mut current = String::new();

    for raw_line in trimmed.lines() {
        let line = raw_line.trim_end();
        if current.len() + line.len() + 1 > max_chars && !current.trim().is_empty() {
            chunks.push(current.trim().to_string());
            current.clear();
        }
        if line.len() > max_chars {
            // Split oversized single line on sentence or whitespace boundaries.
            let mut slice = line;
            while slice.len() > max_chars {
                let mut cut = slice
                    .char_indices()
                    .take_while(|(idx, _)| *idx <= max_chars)
                    .last()
                    .map(|(idx, _)| idx)
                    .unwrap_or(max_chars.min(slice.len()));
                if let Some(ws) = slice[..cut].rfind(char::is_whitespace) {
                    if ws > max_chars / 3 {
                        cut = ws;
                    }
                }
                let piece = slice[..cut].trim();
                if !piece.is_empty() {
                    chunks.push(piece.to_string());
                }
                slice = slice[cut..].trim_start();
            }
            if !slice.is_empty() {
                current.push_str(slice);
                current.push('\n');
            }
            continue;
        }
        current.push_str(line);
        current.push('\n');
    }

    if !current.trim().is_empty() {
        chunks.push(current.trim().to_string());
    }
    chunks
}

fn infer_priority(prompt_lower: &str) -> &'static str {
    if prompt_lower.contains("p1")
        || prompt_lower.contains("urgent")
        || prompt_lower.contains("high priority")
        || prompt_lower.contains("critical")
    {
        "p1"
    } else if prompt_lower.contains("p3") || prompt_lower.contains("low priority") {
        "p3"
    } else if prompt_lower.contains("p4") {
        "p4"
    } else {
        "p2"
    }
}

fn clean_extracted_title(raw: &str, fallback: &str) -> String {
    let cleaned = raw
        .trim()
        .trim_matches(|c: char| matches!(c, '"' | '\'' | '.' | ',' | ':' | '<' | '>'))
        .replace('|', "-")
        .replace('\n', " ");
    let compact: String = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    if compact.is_empty() {
        fallback.to_string()
    } else {
        compact.chars().take(72).collect()
    }
}

fn strip_leading_prefixes<'a>(mut s: &'a str, prefixes: &[&str]) -> &'a str {
    loop {
        let lower = s.trim_start().to_lowercase();
        let mut matched = false;
        for p in prefixes {
            if lower.starts_with(p) {
                let offset = s.len() - s.trim_start().len() + p.len();
                s = s[offset..].trim_start();
                matched = true;
                break;
            }
        }
        if !matched {
            break;
        }
    }
    s
}

/// Ensures explicit user requests to create a To-Do or Note yield a valid `[[ACTION:...]]`
/// block even when the compact 0.8B model omits or misformats the tag.
pub fn synthesize_missing_workspace_action(user_prompt: &str, assistant_reply: &str) -> Option<String> {
    if assistant_reply.contains("[[ACTION:CREATE_TODO|")
        || assistant_reply.contains("[[ACTION:CREATE_NOTE|")
    {
        return None;
    }

    let trimmed = user_prompt.trim();
    let lower = trimmed.to_lowercase();
    if lower.ends_with('?') && !lower.starts_with("can you create") && !lower.starts_with("could you create") {
        return None;
    }

    let wants_todo = ((lower.contains("create ")
        || lower.contains("add ")
        || lower.contains("make "))
        && (lower.contains("to-do") || lower.contains("todo") || lower.contains("task")))
        || lower.starts_with("todo:")
        || lower.starts_with("remind me to ");

    if wants_todo {
        let stripped = strip_leading_prefixes(
            trimmed,
            &[
                "please ",
                "can you ",
                "could you ",
                "create a high priority to-do to ",
                "create a high priority todo to ",
                "create a to-do to ",
                "create to-do to ",
                "create a todo to ",
                "create todo to ",
                "create a to-do for ",
                "create a todo for ",
                "create a to-do ",
                "create a todo ",
                "add a to-do to ",
                "add a todo to ",
                "add a task to ",
                "create a task to ",
                "remind me to ",
                "todo:",
            ],
        );
        let title = clean_extracted_title(stripped, "New To-Do");
        let prio = infer_priority(&lower);
        return Some(format!(
            "[[ACTION:CREATE_TODO|title={title}|priority={prio}|notes=Created via LuminaFlow AI]]"
        ));
    }

    let wants_note = lower.contains("create a note")
        || lower.contains("save a note")
        || lower.contains("make a note")
        || lower.contains("new note titled");

    if wants_note {
        let stripped = strip_leading_prefixes(
            trimmed,
            &[
                "please ",
                "can you ",
                "could you ",
                "save a note titled ",
                "create a note titled ",
                "save a note called ",
                "create a note called ",
                "save a note ",
                "create a note ",
                "make a note ",
                "new note titled ",
            ],
        );
        let (raw_title, raw_body) = if let Some(idx) = stripped.to_lowercase().find(" with ") {
            (&stripped[..idx], stripped[idx + 6..].trim())
        } else if let Some(idx) = stripped.find(':') {
            (&stripped[..idx], stripped[idx + 1..].trim())
        } else {
            (stripped, stripped)
        };
        let title = clean_extracted_title(raw_title, "AI Note");
        let body = if raw_body.is_empty() {
            title.clone()
        } else {
            raw_body.replace('|', "-").replace('\n', " ")
        };
        return Some(format!(
            "[[ACTION:CREATE_NOTE|title={title}|content={body}]]"
        ));
    }

    None
}

fn is_structuring_intent(text_lower: &str) -> bool {
    let starts_question = text_lower.starts_with("how ")
        || text_lower.starts_with("what ")
        || text_lower.starts_with("why ")
        || text_lower.starts_with("when ");
    if starts_question && text_lower.ends_with('?') {
        return false;
    }
    text_lower.contains("structure it")
        || text_lower.contains("structure this")
        || text_lower.contains("structure my")
        || text_lower.contains("structure these")
        || text_lower.contains("structure and clean up")
        || text_lower.contains("organize it")
        || text_lower.contains("organize this")
        || text_lower.contains("organize my")
        || text_lower.contains("organize these")
        || text_lower.contains("clean up this note")
        || text_lower.contains("clean up these notes")
        || text_lower.contains("clean up my active note")
        || text_lower.contains("turn this into headings")
        || text_lower.contains("into headings & checklists")
        || text_lower.starts_with("structure:")
        || text_lower.starts_with("organize:")
}

fn is_pure_structuring_instruction_line(line: &str) -> bool {
    let lower = line.trim().to_lowercase();
    if lower.is_empty() {
        return false;
    }
    is_structuring_intent(&lower) && lower.len() <= 110 && !lower.contains('\n')
}

/// Detects when a Chat message asks LuminaFlow to structure pasted or attached messy notes,
/// returning ONLY the extracted note body so it routes through the fine-tuned JSON->Markdown
/// pipeline instead of colliding with `[[ACTION:...]]` prompt instructions.
pub fn extract_chat_structuring_note(user_content: &str) -> Option<String> {
    let trimmed = user_content.trim();
    if trimmed.is_empty() {
        return None;
    }

    if let Some((prompt_part, context_part)) = trimmed.split_once("\n---\nContext:\n") {
        if !is_structuring_intent(&prompt_part.to_lowercase()) {
            return None;
        }
        let note_body = context_part
            .split_once(":\n")
            .map(|(_, body)| body.trim())
            .unwrap_or_else(|| context_part.trim());
        if note_body.len() >= 10 {
            return Some(note_body.to_string());
        }
        return None;
    }

    if !is_structuring_intent(&trimmed.to_lowercase()) {
        return None;
    }

    let lines: Vec<&str> = trimmed.lines().collect();
    if lines.len() >= 2 {
        let kept: Vec<&str> = lines
            .into_iter()
            .filter(|l| !is_pure_structuring_instruction_line(l))
            .collect();
        let body = kept.join("\n").trim().to_string();
        if body.len() >= 20 {
            return Some(body);
        }
        return None;
    }

    // Single-line form like "structure these notes: buy milk, call dentist, finish report"
    let stripped = strip_leading_prefixes(
        trimmed,
        &[
            "please ",
            "can you ",
            "could you ",
            "structure these notes:",
            "structure this note:",
            "structure my notes:",
            "structure this:",
            "structure:",
            "organize these notes:",
            "organize this note:",
            "organize my notes:",
            "organize this:",
            "organize:",
        ],
    )
    .trim();

    if stripped.len() >= 25 && stripped.len() < trimmed.len() {
        return Some(stripped.to_string());
    }
    None
}

/// Removes `<think>...</think>` reasoning blocks if emitted by a local reasoning model.
pub fn strip_think_tags(input: &str) -> String {
    let mut out = input.to_string();
    while let Some(start) = out.find("<think>") {
        if let Some(end) = out[start..].find("</think>") {
            out.replace_range(start..start + end + "</think>".len(), "");
        } else {
            out.truncate(start);
            break;
        }
    }
    out.trim().to_string()
}

fn is_structural_stopword(w: &str) -> bool {
    matches!(
        w,
        "the"
            | "and"
            | "for"
            | "with"
            | "that"
            | "this"
            | "from"
            | "into"
            | "about"
            | "your"
            | "have"
            | "not"
            | "but"
            | "are"
            | "was"
            | "were"
            | "has"
            | "had"
            | "can"
            | "will"
            | "should"
            | "could"
            | "would"
            | "key"
            | "notes"
            | "note"
            | "action"
            | "actions"
            | "items"
            | "item"
            | "tasks"
            | "task"
            | "summary"
            | "quick"
            | "fragments"
            | "fragment"
            | "unclear"
            | "reminders"
            | "reminder"
            | "checks"
            | "check"
            | "verify"
            | "priority"
            | "high"
            | "review"
            | "checklist"
            | "core"
            | "concepts"
            | "takeaways"
            | "decisions"
            | "discussion"
            | "meeting"
            | "study"
            | "other"
            | "general"
            | "misc"
            | "details"
            | "detail"
            | "topic"
            | "section"
            | "overview"
            | "follow"
            | "followup"
            | "open"
            | "questions"
            | "question"
            | "points"
            | "main"
            | "ideas"
    )
}

fn extract_content_tokens(text: &str) -> HashSet<String> {
    text.split(|c: char| !c.is_alphanumeric() && c != ':' && c != '\'')
        .map(|w| w.trim_matches(|c: char| c == ':' || c == '\'').to_lowercase())
        .filter(|w| {
            let has_digit = w.chars().any(|c| c.is_ascii_digit());
            (has_digit && !w.is_empty()) || (w.len() >= 3 && !is_structural_stopword(w))
        })
        .collect()
}

fn verbatim_structure_fallback(original: &str) -> String {
    let mut fragments: Vec<String> = Vec::new();
    for raw_line in original.lines() {
        let trimmed = raw_line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let mut current = String::new();
        for ch in trimmed.chars() {
            current.push(ch);
            if matches!(ch, '.' | '?' | '!' | ';') {
                let piece = current.trim().to_string();
                if !piece.is_empty() {
                    fragments.push(piece);
                }
                current.clear();
            }
        }
        let rest = current.trim().to_string();
        if !rest.is_empty() {
            fragments.push(rest);
        }
    }

    if fragments.is_empty() {
        return format!("## Quick Notes\n- {}", original.trim());
    }

    let mut checks: Vec<String> = Vec::new();
    let mut notes: Vec<String> = Vec::new();

    for frag in fragments {
        let lower = frag.to_lowercase();
        let is_check = frag.ends_with('?')
            || lower.contains("don't forget")
            || lower.contains("dont forget")
            || lower.contains("don’t forget")
            || lower.contains("remember")
            || lower.contains("need to")
            || lower.contains("todo")
            || lower.contains("to-do")
            || lower.starts_with("buy ")
            || lower.starts_with("call ")
            || lower.starts_with("fix ")
            || lower.starts_with("check ")
            || lower.starts_with("finish ");
        if is_check {
            checks.push(frag);
        } else {
            notes.push(frag);
        }
    }

    let mut sections: Vec<String> = Vec::new();
    if !checks.is_empty() {
        let body = checks
            .iter()
            .map(|c| format!("- [ ] {c}"))
            .collect::<Vec<_>>()
            .join("\n");
        sections.push(format!("## Reminders & Checks\n{body}"));
    }
    if !notes.is_empty() {
        let body = notes
            .iter()
            .map(|n| format!("- {n}"))
            .collect::<Vec<_>>()
            .join("\n");
        sections.push(format!("## Quick Notes\n{body}"));
    }
    sections.join("\n\n")
}

/// Anti-hallucination guard for note structuring:
/// Verifies that the model preserved the user's real words/numbers and did not
/// fabricate unrelated topics. Falls back to faithful verbatim grouping if drift occurs.
pub fn guard_structured_output(original: &str, candidate: &str) -> String {
    let cleaned = strip_think_tags(candidate);
    if cleaned.is_empty() {
        return verbatim_structure_fallback(original);
    }

    let orig_tokens = extract_content_tokens(original);
    if orig_tokens.is_empty() {
        return cleaned;
    }

    let cand_tokens = extract_content_tokens(&cleaned);
    if cand_tokens.is_empty() {
        return verbatim_structure_fallback(original);
    }

    let preserved = orig_tokens
        .iter()
        .filter(|t| cand_tokens.contains(*t))
        .count();
    let recall = preserved as f32 / orig_tokens.len() as f32;

    let novel = cand_tokens
        .iter()
        .filter(|t| !orig_tokens.contains(*t))
        .count();
    let novel_ratio = novel as f32 / cand_tokens.len() as f32;

    // If the model dropped too many original tokens, fabricated mostly new unrelated words,
    // OR dumped 3+ fragmented sentences onto a single giant bullet without actually separating them,
    // fall back to faithful verbatim structuring so every fragment is cleanly organized.
    let bullet_lines = cleaned
        .lines()
        .filter(|l| {
            let t = l.trim();
            t.starts_with("- ") || t.starts_with("* ")
        })
        .count();
    let sentence_breaks = original
        .chars()
        .filter(|c| matches!(c, '.' | '?' | '!' | ';'))
        .count();

    if recall < 0.60
        || (orig_tokens.len() >= 3 && novel_ratio > 0.55)
        || (bullet_lines <= 1 && sentence_breaks >= 3)
    {
        return verbatim_structure_fallback(original);
    }

    cleaned
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn core_prompt_identifies_as_luminaflow() {
        assert!(LUMINAFLOW_CORE_PROMPT.contains("LuminaFlow"));
        assert!(LUMINAFLOW_CORE_PROMPT.contains("ACTION:CREATE_TODO"));
        assert!(LUMINAFLOW_CORE_PROMPT.contains("ACTION:CREATE_NOTE"));
    }

    #[test]
    fn inline_prompt_builds_expected_modes_without_leaking_examples() {
        let (sys, user) = build_inline_prompt("structure", "messy note text");
        assert!(sys.is_empty());
        assert!(!sys.to_lowercase().contains("john"));
        assert!(!sys.to_lowercase().contains("5k"));
        assert!(user.contains("Structure the following input into JSON:"));
        assert!(user.contains("messy note text"));
        let (msys, _) = build_cloud_inline_prompt("structure_meeting", "sync notes");
        assert!(msys.contains("Meeting") || msys.contains("meeting"));
    }

    #[test]
    fn json_structuring_converts_cleanly_to_markdown_without_duplication() {
        let original = "organize home office, call dentist tomorrow 3pm, finish physics report by friday";
        let raw_json = r#"{"sections":[{"category":"Home Office","items":[{"task":"Organize home office","due":null}]},{"category":"Errands","items":[{"task":"Call dentist","due":"tomorrow 3pm"}]},{"category":"Academics","items":[{"task":"Finish physics report","due":"friday"}]}]}"#;
        let md = structured_json_to_markdown("structure", original, raw_json);
        assert!(md.contains("## Home Office"));
        assert!(md.contains("- Organize home office"));
        assert!(md.contains("- [ ] Call dentist *(due: tomorrow 3pm)*"));
        assert!(md.contains("- [ ] Finish physics report *(due: friday)*"));
    }

    #[test]
    fn long_note_chunks_split_cleanly_on_boundaries() {
        let line = "Finish physics report and buy groceries for dinner tonight.";
        let long_text = std::iter::repeat(line).take(80).collect::<Vec<_>>().join("\n");
        let chunks = chunk_note_for_budget(&long_text, 400);
        assert!(chunks.len() > 2);
        assert!(chunks.iter().all(|c| c.len() <= 400));
    }

    #[test]
    fn synthesize_missing_action_recovers_omitted_todo_and_note_tags() {
        let todo = synthesize_missing_workspace_action(
            "Create a high priority To-Do to submit physics lab report",
            "You're all set!",
        )
        .expect("synthesizes todo");
        assert!(todo.contains("[[ACTION:CREATE_TODO|"));
        assert!(todo.contains("priority=p1"));
        assert!(todo.to_lowercase().contains("submit physics lab report"));

        let note = synthesize_missing_workspace_action(
            "Save a note titled Sprint Goals with items: fix login bug",
            "Save a note titled Sprint Goals.",
        )
        .expect("synthesizes note");
        assert!(note.contains("[[ACTION:CREATE_NOTE|title=Sprint Goals|content=items: fix login bug]]"));

        assert!(synthesize_missing_workspace_action("hi", "Hey!").is_none());
    }

    #[test]
    fn strip_think_tags_removes_internal_reasoning() {
        let raw = "<think>internal thought</think>\n# Clean Note\n- Item 1";
        assert_eq!(strip_think_tags(raw), "# Clean Note\n- Item 1");
    }

    #[test]
    fn guard_blocks_hallucinated_output_on_fragmented_notes() {
        let original = "3:47? wrong. yellow tab not the other. charger bag? plant less. 4417 no. luminous. don’t forget what.";
        let hallucinated = "## Key Notes\n- Action Items: Call John about the $5k budget, check server logs for high CPU usage, finish slides by Friday, plant less, buy charger bag, verify 4417 is the right tab.";
        let guarded = guard_structured_output(original, hallucinated);
        assert!(!guarded.to_lowercase().contains("john"));
        assert!(!guarded.to_lowercase().contains("budget"));
        assert!(!guarded.to_lowercase().contains("server"));
        assert!(guarded.contains("3:47?"));
        assert!(guarded.contains("yellow tab not the other."));
        assert!(guarded.contains("4417 no."));
        assert!(guarded.contains("luminous."));
    }

    #[test]
    fn guard_allows_faithful_structured_output() {
        let original = "finish physics lab report by friday, buy milk eggs bread, fix login bug";
        let faithful = "## Tasks\n- [ ] Finish physics lab report by Friday\n- [ ] Fix login bug\n\n## Groceries\n- [ ] Buy milk, eggs, bread";
        assert_eq!(guard_structured_output(original, faithful), faithful);
    }

    #[test]
    fn extract_chat_structuring_note_handles_pasted_attached_and_empty_prompts() {
        let messy = "wait why did I open this tab??\n• need milk + bananas\n• charge powerbank!!\n\nstructure it for me";
        let extracted = extract_chat_structuring_note(messy).expect("extracts messy note");
        assert!(extracted.contains("wait why did I open this tab??"));
        assert!(extracted.contains("charge powerbank!!"));
        assert!(!extracted.to_lowercase().contains("structure it for me"));

        let attached = "Structure and clean up my active note \"Daily\":\n\n---\nContext:\nActive Note \"Daily\":\nbuy eggs\ncall Sam";
        assert_eq!(
            extract_chat_structuring_note(attached).as_deref(),
            Some("buy eggs\ncall Sam")
        );

        assert!(extract_chat_structuring_note("Structure my messy notes into headings & checklists").is_none());
        assert!(extract_chat_structuring_note("What is the best structure for a resume?").is_none());
    }
}
