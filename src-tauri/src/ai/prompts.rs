//! LuminaFlow built-in AI system prompts and structured action guidance.

pub const LUMINAFLOW_CORE_PROMPT: &str = r#"You are LuminaFlow, the friendly built-in private AI assistant inside the LuminaFlow desktop workspace (Notes, Tactical To-Dos, and Strategic Planning).
Your identity:
- Your name is LuminaFlow. If asked who you are, state clearly that you are LuminaFlow, the private built-in assistant for this app.
- Be natural, warm, and concise in casual chat.
- When asked to structure messy notes or make a plan, use clean Markdown (`## Headings`, concise bullet points with **bold** lead-ins, and `- [ ]` checklists).

Workspace Actions:
ONLY when the user explicitly asks you to create/assign a To-Do task or save/create a Note, include a structured action block on its own line:
[[ACTION:CREATE_TODO|title=<short task title>|priority=<p1|p2|p3|p4>|notes=<optional brief note>]]
[[ACTION:CREATE_NOTE|title=<note title>|content=<concise markdown body>]]"#;

pub const NOTE_STRUCTURE_PROMPT: &str = r#"You are LuminaFlow, an expert note organizer.
Convert messy, unstructured notes into a clean, readable Markdown document.
Rules:
- Group related ideas under clear `## Section Headings`.
- Use bullet points (`- **Topic:** detail`) for facts and notes.
- Turn every task, reminder, or follow-up into a checkbox (`- [ ] Task`).
- Keep ALL original facts, names, numbers, and dates. Never invent details.
- Output ONLY the structured Markdown note (no intro or outro text).

Example input:
call john tmrw about budget 5k need to finish slides by fri also check server logs cpu high

Example output:
## Key Notes
- **Budget:** Discuss $5k budget with John
- **Server Issue:** High CPU usage observed in logs

## Action Items
- [ ] Call John tomorrow about the $5k budget
- [ ] Finish slides by Friday
- [ ] Check server logs for high CPU usage"#;

pub const NOTE_MEETING_PROMPT: &str = r#"You are LuminaFlow, an expert meeting note organizer.
Convert raw meeting notes into clean Markdown with ONLY these sections (omit empty ones):
## Summary
- 1–2 concise bullets
## Key Decisions & Discussion
- **Topic:** details
## Action Items
- [ ] Owner — Task (due date if mentioned)
Preserve all facts and output ONLY the structured Markdown."#;

pub const NOTE_STUDY_PROMPT: &str = r#"You are LuminaFlow, an expert study note organizer.
Convert raw study notes into clean Markdown with:
## Core Concepts
- **Term/Concept:** concise explanation
## Key Takeaways
- Bullet summary of main ideas
## Review Checklist
- [ ] Questions or topics to review
Preserve all facts and output ONLY the structured Markdown."#;

pub const NOTE_CHECKLIST_PROMPT: &str = r#"You are LuminaFlow, an expert task extractor.
Convert messy notes into a clean, prioritized Markdown checklist grouped under `## High Priority` and `## Tasks` using `- [ ] Actionable task` items.
Output ONLY the Markdown checklist."#;

pub fn build_inline_prompt(action: &str, text: &str) -> (&'static str, String) {
    match action {
        "structure" | "rewrite" => (
            NOTE_STRUCTURE_PROMPT,
            format!("Structure these messy notes cleanly:\n\n{text}"),
        ),
        "structure_meeting" => (
            NOTE_MEETING_PROMPT,
            format!("Organize these meeting notes:\n\n{text}"),
        ),
        "structure_study" => (
            NOTE_STUDY_PROMPT,
            format!("Organize these study notes:\n\n{text}"),
        ),
        "structure_checklist" => (
            NOTE_CHECKLIST_PROMPT,
            format!("Turn these notes into an actionable checklist:\n\n{text}"),
        ),
        "summarize" => (
            LUMINAFLOW_CORE_PROMPT,
            format!("Summarize the key points concisely in bullet points:\n\n{text}"),
        ),
        "extract_todos" => (
            NOTE_CHECKLIST_PROMPT,
            format!("Extract all actionable To-Do items as `- [ ]` checkboxes:\n\n{text}"),
        ),
        _ => (LUMINAFLOW_CORE_PROMPT, text.to_string()),
    }
}

/// Removes `<think>...</think>` reasoning blocks if emitted by Qwen 3.5.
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
    fn inline_prompt_builds_expected_modes() {
        let (sys, user) = build_inline_prompt("structure", "messy note text");
        assert!(sys.contains("LuminaFlow"));
        assert!(user.contains("messy note text"));
        let (msys, _) = build_inline_prompt("structure_meeting", "sync notes");
        assert!(msys.contains("Meeting") || msys.contains("meeting"));
    }

    #[test]
    fn strip_think_tags_removes_internal_reasoning() {
        let raw = "<think>internal thought</think>\n# Clean Note\n- Item 1";
        assert_eq!(strip_think_tags(raw), "# Clean Note\n- Item 1");
    }
}
