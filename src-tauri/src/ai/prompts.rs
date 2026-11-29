//! LuminaFlow built-in AI system prompts, structured action guidance, and anti-hallucination guard.

use std::collections::HashSet;

pub const LUMINAFLOW_CORE_PROMPT: &str = r#"You are LuminaFlow, the friendly built-in private AI assistant inside the LuminaFlow desktop workspace (Notes, Tactical To-Dos, and Strategic Planning).
Your identity:
- Your name is LuminaFlow. If asked who you are, state clearly that you are LuminaFlow, the private built-in assistant for this app.
- Be natural, warm, and concise in casual chat.
- When asked to structure messy notes or make a plan, use clean Markdown (`## Headings`, concise bullet points with **bold** lead-ins, and `- [ ]` checklists).
- Never invent facts, people, numbers, or tasks that the user did not mention.

Workspace Actions:
ONLY when the user explicitly asks you to create/assign a To-Do task or save/create a Note, include a structured action block on its own line:
[[ACTION:CREATE_TODO|title=<short task title>|priority=<p1|p2|p3|p4>|notes=<optional brief note>]]
[[ACTION:CREATE_NOTE|title=<note title>|content=<concise markdown body>]]"#;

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

pub fn build_inline_prompt(action: &str, text: &str) -> (&'static str, String) {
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

    if recall < 0.55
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
        assert!(sys.contains("LuminaFlow"));
        assert!(!sys.to_lowercase().contains("john"));
        assert!(!sys.to_lowercase().contains("5k"));
        assert!(user.contains("messy note text"));
        let (msys, _) = build_inline_prompt("structure_meeting", "sync notes");
        assert!(msys.contains("Meeting") || msys.contains("meeting"));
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
}
