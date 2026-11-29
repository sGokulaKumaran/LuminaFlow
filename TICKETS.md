# Project Tickets

- **Project Path:** `e:\My projects\Advanced to do app`
- **Spec / Plan Source:** `Conversation context (LuminaFlow Master Plan)`
- **Active Ticket:** `None`
- **Paused Ticket:** `None`
- **Next Up:** `T-003`

## Ticket Overview

| ID | Status | Title | Depends On |
| :--- | :--- | :--- | :--- |
| T-001 | `[x]` | Tactical & Strategic To-Do Backend (Rust + SQLite) | None |
| T-002 | `[x]` | Tactical To-Do UI (Smart Views, List & Kanban) | T-001 |
| T-002A | `[x]` | OneNote Vertical Notebook UI & Soft-Delete Trash | T-001 |
| T-002B | `[x]` | OneNote Shortcuts & To-Do UX Overhaul (Logbook, Undo, Trash) | T-001, T-002, T-002A |
| T-002C | `[x]` | OneNote Freestyle Infinite Canvas, Shapes & Copy/Move Page | T-002A, T-002B |
| T-002D | `[x]` | OneNote Core Canvas & Note-Taking Suite | T-002C |
| T-002E | `[x]` | True OneNote Canvas Editor Fidelity | T-002D |
| T-003 | `[ ]` | Strategic Plan UI & Visual Graph Suite | T-001, T-002 |
| T-004 | `[ ]` | Windows System Tray & Dual-Cadence Notification Scheduler | T-001 |
| T-005 | `[ ]` | Credential Vault (`keyring`) & Hybrid Cloud AI Auto-Router (Rust) | T-001 |
| T-006 | `[ ]` | Local `llama.cpp` (`llama-server`) Sidecar & GGUF Model Registry | T-005 |
| T-007 | `[ ]` | Minimal Icon-Based AI Chat, `Ctrl+J` Panel, Settings & Inline Note AI | T-005, T-006 |
| T-008 | `[ ]` | Windows NSIS `.exe` Packaging, E2E Verification & Polish | T-003, T-004, T-007 |

> Status Legend: `[ ]` Pending | `[~]` In Progress | `[x]` Done | `[!]` Revision

---

## Ticket Details

### T-001: Tactical & Strategic To-Do Backend (Rust + SQLite)
- **Status:** `[x]` Done
- **Depends On:** None
- **Context Pointers:** `src-tauri/src/db/schema.sql` (L112-L175), `src-tauri/src/lib.rs`, `src-tauri/src/todos/mod.rs`, `src-tauri/tests/todos_integration.rs`
- **Functionality & Scope:**
  - Rust CRUD & Smart Views (`inbox`, `today`, `upcoming`, `project`, `all`) for `tasks`, `subtasks`, `task_tags`, `strategic_goals`, and `strategic_checkins`.
  - Auto-increment `+1` check-in (`source = 'task_auto'`) on linked task completion, revert on unmark, and sync on `strategic_goal_id` swap.
  - Strategic analytics (`get_strategic_goal_analytics`: period buckets, heatmap, pace `ahead`/`on_track`/`behind`).
- **Acceptance Criteria:**
  - `cargo test` passes in `src-tauri/` with zero failures.
- **Notes:** Completed & code-reviewed 2026-11-28 — 16 snake_case Tauri commands registered, atomic SQLite transactions, UTC `Z` normalization, `deserialize_double_option` for JSON `null` clearing; `cargo test` 20/20 passed.

### T-002: Tactical To-Do UI (Smart Views, List & Kanban)
- **Status:** `[x]` Done
- **Depends On:** T-001
- **Context Pointers:** `src/App.tsx`, `src/lib/tauri.ts`, `src/lib/types.ts`, `src/lib/todosFallback.ts`, `src/stores/useTodoStore.ts`, `src/features/todo/`
- **Functionality & Scope:**
  - Replace `workspace-todo` placeholder with Tactical/Strategic segmented switcher, Smart Views (`Inbox`, `Today`, `Upcoming`, `Projects`), Things 3-style expandable task rows, List & Kanban views, quick-add with priority (`P1-P4`), due date, reminder time, tags, subtasks, and optional Strategic Goal link.
- **Acceptance Criteria:**
  - `npm test` and `npm run build` pass with zero errors.
- **Notes:** Completed 2026-11-28 — implemented `useTodoStore.ts`, `todosFallback.ts`, `TodoWorkspace.tsx`, `QuickAddTask.tsx`, `TodoListView.tsx`, `TodoKanbanView.tsx`, and `TodoWorkspace.test.tsx`; `npm test` (26/26) and `npm run build` passed.

### T-002A: OneNote Vertical Notebook UI & Soft-Delete Trash
- **Status:** `[x]` Done
- **Depends On:** T-001
- **Context Pointers:** `src-tauri/src/db/schema.sql`, `src-tauri/src/db/mod.rs`, `src-tauri/src/notes/mod.rs`, `src-tauri/src/notes/export.rs`, `src/stores/useNotesStore.ts`, `src/features/notes/NotesWorkspace.tsx`, `src/features/notes/DeleteConfirmModal.tsx`, `src/features/notes/DeletedNotesModal.tsx`, `src/features/notes/NoteContextMenu.tsx`
- **Functionality & Scope:**
  - Redesign Notes into Microsoft OneNote's Vertical Tabs layout: Pane 1 has expandable/collapsible Notebooks with nested colored-tab Sections (`+ New Section` inside each notebook) and Deleted Notes + Tags footer; Pane 2 has FTS5 Search, `+ Add Page`, and collapsible 2-level Page/Subpage tree; both panes collapsible and resizable.
  - Add drag-and-drop reordering for Notebooks, Sections, and Pages, plus right-click / `...` context menu (Rename, Color picker, Add Subpage, Make Subpage, Promote Subpage, Delete).
  - Replace immediate hard-delete with Confirmation Dialog (`DeleteConfirmModal`) + SQLite soft-delete (`deleted_at`) + recoverable `DeletedNotesModal` (Restore, Permanent Delete, Empty Trash).
- **Acceptance Criteria:**
  - `cargo test` in `src-tauri/`, `npm test`, and `npm run build` pass with zero errors.
- **Notes:** Completed 2026-11-28 — `cargo test` (20/20), `npm test` (27/27), and `npm run build` passed.

### T-002B: OneNote Shortcuts & To-Do UX Overhaul (Logbook, Undo, Trash)
- **Status:** `[x]` Done
- **Depends On:** T-001, T-002, T-002A
- **Context Pointers:** `src/features/notes/NotesWorkspace.tsx`, `src/features/notes/NotesShortcutsModal.tsx`, `src-tauri/src/db/schema.sql`, `src-tauri/src/todos/tasks.rs`, `src-tauri/src/todos/commands.rs`, `src/lib/todosFallback.ts`, `src/stores/useTodoStore.ts`, `src/features/todo/`
- **Functionality & Scope:**
  - Add OneNote keyboard shortcuts (`Ctrl+N`, `Ctrl+Shift+Alt+N`, `Ctrl+T`, `Ctrl+Alt+]`, `Ctrl+Alt+[`, `Ctrl+Shift+*`, `Ctrl+Tab`, `Ctrl+PageUp`/`Down`, `Ctrl+E`, `Delete`) + `?` Shortcuts cheatsheet modal in Notes.
  - Remove hardcoded sample data (`Finish 3 LeetCode problems/week`, sample tasks) from `todosFallback.ts`; fix dark-mode `<select>` dropdowns and `QuickAddTask` stale project/reminder bugs.
  - Add Things 3/Todoist-style **Logbook** view + bottom-left **Undo toast** (`Ctrl+Z`), plus Confirmation Dialog + SQLite soft-delete **Trash** view (`Restore`, `Delete Permanently`, `Empty Trash`), overdue badges, inline tag removal, and Kanban card actions.
- **Acceptance Criteria:**
  - `cargo test` in `src-tauri/`, `npm test`, and `npm run build` pass with zero errors.
- **Notes:** Completed 2026-11-28 — `cargo test` (20/20), `npm test` (28/28), and `npm run build` passed.

### T-002C: OneNote Freestyle Infinite Canvas, Shapes & Copy/Move Page
- **Status:** `[x]` Done
- **Depends On:** T-002A, T-002B
- **Context Pointers:** `src-tauri/src/notes/mod.rs`, `src/features/notes/FreestyleCanvas.tsx`, `src/features/notes/MoveOrCopyPageModal.tsx`, `src/features/notes/NotesWorkspace.tsx`, `src/features/notes/NoteContextMenu.tsx`, `src/stores/useNotesStore.ts`
- **Functionality & Scope:**
  - Upgrade page editor to a OneNote-style Freestyle Infinite Canvas (`FreestyleCanvas.tsx`): click anywhere to create draggable, width-resizable Note Containers (TipTap), plus Shapes (`Rectangle`, `Circle`, `Triangle`, `Line`, `Arrow`) and Freehand Ink strokes; auto-migrate legacy TipTap docs.
  - Add `copy_page_to_section` and `move_page_to_section` (Rust + fallback + `MoveOrCopyPageModal` + `Ctrl+C`/`Ctrl+V`/`Ctrl+Alt+M`).
  - Add `{ capture: true }` + browser-safe `Alt+N`/`Alt+Shift+N`/`Alt+T`/`Alt+]`/`Alt+[` shortcut aliases so shortcuts work on both `localhost` and Tauri desktop.
- **Acceptance Criteria:**
  - `cargo test` in `src-tauri/`, `npm test`, and `npm run build` pass with zero errors.
- **Notes:** Completed 2026-11-29 — `cargo test` (20/20), `npm test` (28/28), and `npm run build` passed.

### T-002D: OneNote Core Canvas & Note-Taking Suite
- **Status:** `[x]` Done
- **Depends On:** T-002C
- **Context Pointers:** `src/lib/types.ts`, `src/stores/useNotesStore.ts`, `src/features/notes/FreestyleCanvas.tsx`, `src/features/notes/NotesWorkspace.tsx`, `src/features/notes/NoteContextMenu.tsx`
- **Functionality & Scope:**
  - Replicate core OneNote features identified from `ONENOTE.EXE` / `onmain.DLL` via REA: Rule Lines & Grid Paper (`paperStyle`, `pageColor`), Canvas Zoom (`50%`–`200%` + `Ctrl+Wheel`), Highlighter pen + Stroke Thickness, Full-Page distraction-free toggle, Inline Note Tags (`Important`, `Question`, `Idea`, `Remember`), Internal `[[Page]]` links (`Copy Link to Page` + Insert Link picker), and pinned Quick Notes shortcut.
- **Acceptance Criteria:**
  - `npm test` and `npm run build` pass with zero errors.
- **Notes:** Completed 2026-11-29 — `npm test` (28/28) and `npm run build` passed.

### T-002E: True OneNote Canvas Editor Fidelity
- **Status:** `[x]` Done
- **Depends On:** T-002D
- **Context Pointers:** `src/features/notes/TipTapEditor.tsx`, `src/features/notes/FreestyleCanvas.tsx`
- **Functionality & Scope:**
  - Fix right-click spawning containers (`e.button === 0` only); auto-focus newly created containers and auto-remove empty containers on click-away.
  - Render idle Note Containers as borderless/transparent until hovered or focused, and show formatting toolbar only on the active container.
  - Add shape dragging & `Delete`/`Backspace` removal, `Shift+Drag` container merging, and a right-click canvas context menu.
- **Acceptance Criteria:**
  - `npm test` and `npm run build` pass with zero errors.
- **Notes:** Completed 2026-11-29 — `npm test` (29/29) and `npm run build` passed.

### T-003: Strategic Plan UI & Visual Graph Suite
- **Status:** `[ ]` Pending
- **Depends On:** T-001, T-002
- **Context Pointers:** `src/features/todo/StrategicDashboard.tsx` (new), `src/features/todo/charts/` (new)
- **Functionality & Scope:**
  - Build Strategic Goal cards (`weekly`/`monthly`/`quarterly`/`yearly`), manual `+1` check-in & editing, Period Progress Bar & Trend Line Chart (Target vs. Actual), GitHub-style Consistency Heatmap, and Pace Indicator badge (`Ahead` / `On Track` / `Behind`).
- **Acceptance Criteria:**
  - `npm test` (including chart/heatmap data transform tests) and `npm run build` pass.
- **Notes:**

### T-004: Windows System Tray & Dual-Cadence Notification Scheduler
- **Status:** `[ ]` Pending
- **Depends On:** T-001
- **Context Pointers:** `src-tauri/src/lib.rs`, `src-tauri/src/notifications.rs` (new), `src-tauri/src/tray.rs` (new)
- **Functionality & Scope:**
  - Register Windows System Tray (`Open LuminaFlow`, `Quick Add Task`, `Quit`) with close-to-tray behavior.
  - Implement Rust `tokio::time::interval` scheduler for Tactical `reminder_at` + 15-min due-soon alerts, Strategic 3x/week pace digest, and Quiet Hours suppression.
- **Acceptance Criteria:**
  - `cargo test` with stubbed clock/notifier verifies all 4 notification rules.
- **Notes:**

### T-005: Credential Vault (`keyring`) & Hybrid Cloud AI Auto-Router (Rust)
- **Status:** `[ ]` Pending
- **Depends On:** T-001
- **Context Pointers:** `src-tauri/src/vault.rs` (new), `src-tauri/src/ai/` (new)
- **Functionality & Scope:**
  - Windows Credential Manager API key vault; Intent Classifier (`Fast`, `Reasoning`, `Coding`, `General`); Gemini native SSE + OpenAI-compat SSE (OpenRouter, NVIDIA NIM, Grok); Health-Aware Circuit Breaker (`429`/`5xx`/timeout exponential backoff); Tauri `Channel` streaming; all 8 Agentic Workspace Tools.
- **Acceptance Criteria:**
  - `cargo test` with mocked `keyring` + local mock HTTP/SSE servers verifies routing, SSE parsing, failover, and all 8 tools.
- **Notes:**

### T-006: Local `llama.cpp` (`llama-server`) Sidecar & GGUF Model Registry
- **Status:** `[ ]` Pending
- **Depends On:** T-005
- **Context Pointers:** `src-tauri/src/ai/local_sidecar.rs` (new), `src-tauri/tauri.conf.json`
- **Functionality & Scope:**
  - Wire `llama-server.exe` sidecar/auto-download manager, `%APPDATA%/LuminaFlow/models/` GGUF registry (Llama, Mistral, LFM3, custom `.gguf`), and `Enable Local Models` (Hybrid) vs `Enable Only Local Models` (100% offline) routing enforcement.
- **Acceptance Criteria:**
  - `cargo test` verifies local-only enforcement, hybrid fallback, and sidecar lifecycle.
- **Notes:**

### T-007: Minimal Icon-Based AI Chat, `Ctrl+J` Panel, Settings & Inline Note AI
- **Status:** `[ ]` Pending
- **Depends On:** T-005, T-006
- **Context Pointers:** `src/features/chat/` (new), `src/components/AiSlideOver.tsx`, `src/features/settings/` (new), `src/features/notes/TipTapEditor.tsx`
- **Functionality & Scope:**
  - Build Gemini/Claude-style adaptive pill composer (zero manual model picker, 3-state Send/Stop button, `+` context attach, docked `Enable Local Models` / `Enable Only Local Models` icon toggles), live streaming with `LuminaLogo` states, whisper-quiet tool status lines, full Settings UI (Cloud keys, Local GGUF manager, Notifications/Quiet Hours), and TipTap inline AI actions (Rewrite, Summarize, Extract To-Dos).
- **Acceptance Criteria:**
  - `npm test` and `npm run build` pass.
- **Notes:**

### T-008: Windows NSIS `.exe` Packaging, E2E Verification & Polish
- **Status:** `[ ]` Pending
- **Depends On:** T-003, T-004, T-007
- **Context Pointers:** `src-tauri/tauri.conf.json`, `tests/e2e/`
- **Functionality & Scope:**
  - Run full `cargo test`, `npm test`, `npm run build`, Playwright E2E suite, and `npm run tauri build` to produce and verify the Windows NSIS `.exe` installer.
- **Acceptance Criteria:**
  - All tests green and Windows NSIS `.exe` installer generated cleanly.
- **Notes:**
