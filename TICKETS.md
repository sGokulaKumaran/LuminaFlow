# Project Tickets

- **Project Path:** `e:\My projects\Advanced to do app`
- **Spec / Plan Source:** `Conversation context (LuminaFlow Master Plan)`
- **Active Ticket:** `None`
- **Paused Ticket:** `None`
- **Next Up:** `T-002`

## Ticket Overview

| ID | Status | Title | Depends On |
| :--- | :--- | :--- | :--- |
| T-001 | `[x]` | Tactical & Strategic To-Do Backend (Rust + SQLite) | None |
| T-002 | `[ ]` | Tactical To-Do UI (Smart Views, List & Kanban) | T-001 |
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
- **Context Pointers:** `src-tauri/src/db/schema.sql` (L112-L175), `src-tauri/src/lib.rs`, `src-tauri/src/error.rs`, `src-tauri/src/todos/` (new)
- **Functionality & Scope:**
  - Implement Rust CRUD & query commands for `tasks` (Smart Views: `inbox`, `today`, `upcoming`, `all`, `project`; priorities `1..4`; `status` `todo`/`in_progress`/`done`; `due_at`, `reminder_at`, `strategic_goal_id`, `sort_order`).
  - Implement `subtasks` CRUD (`add_subtask`, `toggle_subtask`, `delete_subtask`) and `task_tags` assignment (`set_task_tags`).
  - Implement `strategic_goals` CRUD (`list_strategic_goals`, `create_strategic_goal`, `update_strategic_goal`, `delete_strategic_goal`) and `strategic_checkins` (`log_strategic_checkin`, `list_strategic_checkins`).
  - Auto-increment `+1` check-in (`source = 'task_auto'`) when a linked tactical task transitions to `done` (idempotent via `idx_checkins_task_auto`), and remove/revert if unmarked from `done`.
  - Implement analytics helper (`get_strategic_goal_analytics`) computing current period progress, period history buckets (Target vs. Actual), daily heatmap counts, and Pace Indicator (`on_track` / `ahead` / `behind`).
  - Register all Tauri commands in `src-tauri/src/lib.rs`.
- **Acceptance Criteria:**
  - `cargo test` passes in `src-tauri/` with unit & integration tests covering task CRUD, smart views, subtasks, tags, linked `strategic_goal_id` auto-increment, manual check-ins, and pace calculations.
- **Notes:** Completed 2026-11-28 — implemented `src-tauri/src/todos/mod.rs`, registered 16 Tauri commands in `src-tauri/src/lib.rs`, added `src-tauri/tests/todos_integration.rs`; `cargo test` 19/19 passed.

### T-002: Tactical To-Do UI (Smart Views, List & Kanban)
- **Status:** `[ ]` Pending
- **Depends On:** T-001
- **Context Pointers:** `src/App.tsx`, `src/lib/tauri.ts`, `src/lib/types.ts`, `src/stores/useTodoStore.ts` (new), `src/features/todo/` (new)
- **Functionality & Scope:**
  - Replace `workspace-todo` placeholder with Tactical/Strategic segmented switcher, Smart Views (`Inbox`, `Today`, `Upcoming`, `Projects`), Things 3-style expandable task rows, List & Kanban views, quick-add with priority/due/reminder/goal link.
- **Acceptance Criteria:**
  - `npm test` and `npm run build` pass with zero errors.
- **Notes:**

### T-003: Strategic Plan UI & Visual Graph Suite
- **Status:** `[ ]` Pending
- **Depends On:** T-001, T-002
- **Context Pointers:** `src/features/todo/StrategicDashboard.tsx` (new), `src/features/todo/charts/` (new)
- **Functionality & Scope:**
  - Build Strategic Goal cards (Weekly/Monthly/Quarterly/Yearly), manual `+1` check-in & editing, Period Progress Bar & Trend Line Chart (Target vs. Actual), GitHub-style Consistency Heatmap, and Pace Indicator badge.
- **Acceptance Criteria:**
  - `npm test` (including chart/heatmap data transform tests) and `npm run build` pass.
- **Notes:**

### T-004: Windows System Tray & Dual-Cadence Notification Scheduler
- **Status:** `[ ]` Pending
- **Depends On:** T-001
- **Context Pointers:** `src-tauri/src/lib.rs`, `src-tauri/src/notifications.rs` (new), `src-tauri/src/tray.rs` (new)
- **Functionality & Scope:**
  - Register Windows System Tray (`Open LuminaFlow`, `Quick Add Task`, `Quit`) with close-to-tray behavior.
  - Implement Rust `tokio::time::interval` scheduler for Tactical `reminder_at` + 15-min due-soon alerts, Strategic 3x/week digest, and Quiet Hours suppression.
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
