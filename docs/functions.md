# LuminaFlow Functions & Mechanisms

> [← Back to README](../README.md) · [System Architecture](architecture.md) · [Fine-Tuning Guide](fine-tuning.md)

This guide explains **everything LuminaFlow does from a user and product-engineering perspective** — how the notebook canvas, ink engine, tactical to-dos, and on-device AI work under the hood.

---

## 1. Freeform OneNote-Style Notes Workspace

<div align="center">
  <img src="assets/notes-freestyle-dark.png" alt="LuminaFlow 3-Pane Notes Workspace with Freestyle Canvas and Ink Tools" width="95%" />
</div>

### 3-Pane Hierarchy & Navigation
- **Pane 1 — Notebooks & Nested Sections** (`224px` default width, resizable `176px`–`360px`, collapsible):
  - Expandable notebooks with color-coded sections (`8` OneNote colors in `NoteContextMenu.tsx`), drag-and-drop reordering (`reorder_notebooks`, `reorder_sections`), and right-click context menus.
  - Dedicated **Quick Notes** shortcut (`openQuickNotes`), **Deleted Notes** trash counter, and global **Tags** filter pills.
- **Pane 2 — FTS5 Search & 2-Level Page Tree** (`256px` default width, resizable `200px`–`420px`, collapsible):
  - Full-text search bar (`200ms` debounce) backed by SQLite FTS5 (`unicode61 remove_diacritics 1`) with BM25 ranking across title (`5.0`), body (`1.0`), and tags (`3.0`).
  - Nested Pages and Subpages (`depth < 2` enforced cleanly on both client and Rust backend with cycle prevention and same-section parenting).
- **Pane 3 — Freestyle Canvas & Rich Header**:
  - Inline title editor, live autosave indicator (`450ms` debounce with race-guarded `navigationSeq`), Full-Page toggle, Keyboard Shortcuts modal (`?`), split **Structure Note** menu, **Export** (`Markdown` or `JSON`), and inline **Page Tags** chip editor.

---

## 2. Freestyle Canvas, Rich Text & Ink Engine

Every page stores an `onenote_canvas` JSON document (`src/features/notes/FreestyleCanvas.tsx`) unifying **text containers**, **vector ink strokes**, and **geometric shapes** on a single auto-growing surface (legacy TipTap `doc` JSON migrates automatically on load).

### Freestyle Text Containers
- **Click-Anywhere Spawning:** Left-clicking empty canvas space in `Type` mode creates a `420px`-wide TipTap container snapped to a `16px` grid (hold `Alt` to disable snapping). Empty containers are pruned automatically when focus leaves.
- **Drag, Merge & 8-Direction Resize:**
  - Drag a container header (`GripHorizontal`) anywhere on the canvas.
  - **`Shift+Drag`** over another container merges the two containers cleanly.
  - Resize from any edge or corner (`180–1200px` width, `72–2000px` height); double-clicking resets auto-fit height.
- **Canvas Environment:**
  - **Paper Styles:** `None`, `Ruled Narrow` (`24px`), `Ruled Wide` (`36px`), `Grid Small` (`20px`), `Grid Large` (`36px`).
  - **Page Colors:** `Default`, `Slate` (`#181C24`), `Midnight` (`#131A2A`), `Forest` (`#14201B`), `Warm` (`#221C18`).
  - **Zoom:** `50%`–`200%` via toolbar controls or `Ctrl+Wheel`.
  - **Internal Page Links & Note Tags:** Insert `[[Page]]` links (`Open →` jump) and quick markers (`★ [Important]`, `? [Question]`, `💡 [Idea]`, `📌 [Remember]`).

### TipTap Rich Text & Extensions (`2.27.3`)
Inside each container, `TipTapEditor.tsx` provides:
- **Marks & Blocks:** Headings `H1`–`H3`, Bold, Italic, Underline (`Mod-u`), Strikethrough, Text Color (`10` swatches), Highlighter (`Mod-Shift-h`, `6` swatches), Font Size (`12px`–`28px`), Alignment (`left`/`center`/`right`), Nested Checklists (`TaskList`/`TaskItem`), Resizable 3×3 Tables, Syntax-Highlighted Code Blocks (`lowlight`), and Images (URL or base64 upload).
- **Custom Callouts (`src/features/notes/extensions/CalloutNode.ts`):** 4 interactive callout variants (`info`, `warning`, `tip`, `danger`) with an inline variant switcher.
- **`/` Slash Command Menu (`src/features/notes/extensions/SlashCommand.tsx`):** `16` quick commands (`13` block types + `AI: Rewrite`, `AI: Summarize`, `AI: Extract To-Dos`).
- **Floating Selection Toolbar (`src/features/notes/SelectionFloatie.tsx`):** Non-activating selection bubble with formatting controls plus `Rewrite`, `Summarize`, and `To-Dos` inline AI buttons.

### Bezier Ink, Erasers, Lasso & Shapes (`inkUtils.ts`)
- **8 Default Ink Presets:** `4` Pens (Cyan, Indigo, Red, Ink), `1` Pencil (`0.82` opacity), and `3` Highlighters (Yellow, Green, Pink), plus a custom width slider and `10` color swatches.
- **Quadratic Bezier Smoothing:** Raw pointer samples are rendered into smooth SVG quadratic Bezier paths (`pointsToSmoothSvgPath`).
- **Dual Eraser Modes:**
  - **Stroke Eraser:** Removes any stroke intersecting the eraser radius.
  - **Point Eraser:** Densifies segments and splits strokes cleanly around the eraser circle (`eraseStrokeByCircle`), with `Small` (`8px`), `Medium` (`16px`), and `Large` (`28px`) radii.
- **Lasso Selection:** Ray-casting polygon selection (`pointInPolygon` / `strokeIntersectsLasso`) supporting bulk drag-move, recolor, and delete.
- **5 Geometric Shapes:** `Rectangle`, `Circle`, `Triangle`, `Line`, and `Arrow` with drag-move and `Delete`/`Backspace` removal.

### Unified Page-Level Undo / Redo
Unlike standard editors that isolate undo per text box, `FreestyleCanvas.tsx` maintains a page-level `PageHistoryStack` (`MAX_HISTORY_STEPS = 100`, `TYPING_COALESCE_MS = 500`) across **containers, ink strokes, shapes, paper styles, and AI replacements**. Pressing `Ctrl+Z` immediately reverts an AI **Structure Note** pass or restores erased ink.

---

## 3. Tactical & Strategic To-Dos

<div align="center">
  <img src="assets/todo-kanban-list.png" alt="LuminaFlow To-Do Kanban Board and Smart Views" width="95%" />
</div>

### Smart Views & Tactical Planning
- **Smart Views Sidebar:** `Inbox`, `Today`, `Upcoming`, `All Tasks`, `Logbook` (completed items), and `Trash` (soft-deleted items with Restore / Permanent Delete / Empty Trash), with live counts and per-project filters.
- **List & Kanban Layouts:**
  - **List View (`TodoListView.tsx`):** Expandable rows with completion circle, priority badges (`P1`–`P4`), due dates, subtask counters, inline subtasks CRUD, notes, and tag chips.
  - **Kanban View (`TodoKanbanView.tsx`):** Three columns (`To Do`, `In Progress`, `Done`) supporting HTML5 drag-and-drop plus quick status pills.
- **6-Second Undo Toast (`TodoUndoToast.tsx`):** Completing a task spawns a bottom-left undo toast (`6000ms` timer + `Ctrl/Cmd+Z` shortcut) so accidental completions revert cleanly.

### Strategic Goals Status (Backend Implemented · UI Roadmap `T-003`)
- **What works today:** The Rust backend (`src-tauri/src/todos/strategic.rs`) and SQLite schema (`strategic_goals`, `strategic_checkins`) fully support weekly/monthly/quarterly/yearly goals, pace calculations (`ahead`, `on_track`, `behind`), daily heatmaps, and **atomic `+1` check-ins** automatically logged when a linked tactical task is completed (and reverted if reopened).
- **What is on the roadmap:** The `Strategic Plan` tab in `TodoWorkspace.tsx` currently displays a `T-003` placeholder showing tracked goal counts until the visual graph & check-in UI is wired up.

---

## 4. LuminaFlow AI Mechanisms

<div align="center">
  <img src="assets/ai-chat-slideover.png" alt="LuminaFlow Ctrl+J AI Slide-Over with Action Proposals" width="95%" />
</div>

### 1. One-Click Note Structuring (4 Styles)
Clicking **Structure Note** (or choosing from its `▾` dropdown) captures the active page's text, runs inference at low temperature (`structureTemperature: 0.15`), disables reasoning tokens (`enable_thinking: false`), strips any `<think>...</think>` blocks, runs the anti-hallucination guard, converts Markdown into native TipTap nodes (`markdownToTipTap.ts`), and replaces the primary container in-place while preserving ink strokes, shapes, and `Ctrl+Z` history:

| Style | Action ID | Output Format |
|---|---|---|
| **Clean Outline** (default) | `structure` | `## Headings`, **bold** lead-ins, bullets, `- [ ]` checkboxes, `## Quick Fragments` |
| **Meeting Notes** | `structure_meeting` | `## Summary`, `## Key Decisions & Discussion`, `## Action Items` |
| **Study Notes** | `structure_study` | `## Core Concepts`, `## Key Takeaways`, `## Review Checklist` |
| **Action Checklist** | `structure_checklist` | `## High Priority` and `## Tasks` with `- [ ]` checkboxes |

### 2. Anti-Hallucination Guard (`guard_structured_output`)
Small `0.8B` models can occasionally drop details or hallucinate filler under complex inputs. Both the Rust backend (`src-tauri/src/ai/prompts.rs`) and browser fallback (`src/lib/aiManifest.ts`) enforce a deterministic verification pass on every structuring run:
1. Extracts alphanumeric/time tokens (filtering structural stopwords).
2. Checks **token recall** (`preserved / original < 0.60`), **novel word drift** (`orig_tokens >= 3 && novel_ratio > 0.55`), and **collapsed bullet detection** (`bullet_lines <= 1 && sentence_breaks >= 3`).
3. If drift or collapse occurs, it automatically falls back to `verbatim_structure_fallback()`, grouping every original sentence cleanly under `## Reminders & Checks` (`- [ ]`) and `## Quick Notes` (`- `) without losing a single word or number.

### 3. Private Chat, `Ctrl+J` Slide-Over & Action Proposals
- **Full Chat Workspace & `Ctrl+J` Slide-Over (`AiSlideOver.tsx`):** Streams replies token-by-token (`AiStreamEvent::Delta`) and lets you attach the active note (`Attach Note`) for context.
- **One-Click Workspace Actions (`parseAiActionProposals`):** When you ask LuminaFlow to create tasks or notes, `LUMINAFLOW_CORE_PROMPT` outputs structured blocks (`[[ACTION:CREATE_TODO|title=...|priority=...|notes=...]]` or `[[ACTION:CREATE_NOTE|title=...|content=...]]`), rendered as clickable **Create To-Do** / **Create Note** buttons right below the reply.
- **Insert & Copy Utilities:** Every assistant reply offers one-click **Copy** and **Insert into "{Active Page}"**.
- **Model Switcher:** Switch seamlessly between built-in **LuminaFlow AI** (`Qwen3.5-0.8B-LuminaFlow-FT.gguf`), imported custom `.gguf` files, or any external API provider configured in **Settings**.

---

## 5. Soft-Delete Trash & Export

- **Notes Trash (`DeletedNotesModal.tsx`):** Soft-deleting a notebook, section, or page moves it to Trash with cascade protection, allowing one-click restore, permanent delete, or Empty Trash.
- **Export (`ExportModal.tsx` / `src-tauri/src/notes/export.rs`):** Export a single `page`, `section`, or entire `notebook` as GitHub-Flavored Markdown (preserving task lists, escaped tables, fenced code, and `[!NOTE]`/`[!WARNING]` callouts) or structured `JSON` (`schema_version: 1`).

---

## ⌨️ Keyboard Shortcuts Reference

### Global Shortcuts (`src/App.tsx`)
| Shortcut | Action |
|---|---|
| `Ctrl/Cmd + K` | Toggle Command Palette |
| `Ctrl/Cmd + J` | Toggle `Lumina Assistant` AI Slide-Over |
| `Escape` | Close Command Palette or AI Slide-Over |

### Notes & Canvas Shortcuts (`NotesWorkspace.tsx` & `FreestyleCanvas.tsx`)
| Shortcut | Action |
|---|---|
| `Ctrl+N` / `Alt+N` | Create new page in active section |
| `Ctrl+Shift+Alt+N` / `Alt+Shift+N` | Create subpage under active page |
| `Ctrl+T` / `Alt+T` | Create new section in active notebook |
| `Ctrl+Alt+M` | Open Move / Copy Page modal |
| `Ctrl+C` / `Ctrl+V` *(outside editor)* | Copy / Paste page |
| `Ctrl+Alt+]` / `Ctrl+Alt+[` | Indent (make subpage) / Promote subpage |
| `Ctrl+Shift+*` | Expand / collapse all subpages |
| `Ctrl+E` | Focus FTS5 notes search bar |
| `Ctrl+Tab` / `Alt+]` / `Alt+[` | Cycle sections |
| `Ctrl+PageUp` / `Ctrl+PageDown` | Cycle pages |
| `Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z` | Unified page-level Undo / Redo |
| `Ctrl+Wheel` | Zoom canvas (`50%`–`200%`) |
| `Shift+Drag` *(container)* | Merge dragged container into target container |
| `Alt+Click` *(canvas)* | Spawn container without `16px` grid snap |
| `?` | Open Keyboard Shortcuts modal |
