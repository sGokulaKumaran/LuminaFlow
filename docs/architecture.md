# LuminaFlow System Architecture

> [← Back to README](../README.md) · [Functions & Mechanisms](functions.md) · [Setup Guide](setup.md)

This document explains how LuminaFlow is structured across its **React + TypeScript frontend**, **Tauri v2 Rust backend**, **SQLite + FTS5 persistence engine**, and **hybrid Local/Cloud AI router**.

<div align="center">
  <img src="assets/architecture-flow.svg" alt="LuminaFlow Animated System Architecture" width="100%" />
</div>

---

## 1. High-Level Request & Data Flow

```mermaid
sequenceDiagram
    participant UI as React + TipTap UI
    participant Store as Zustand Store
    participant Bridge as src/lib/tauri.ts
    participant Rust as Tauri v2 Commands (lib.rs)
    participant DB as SQLite (WAL + FTS5)
    participant AI as llama-server (:11435) / Cloud API

    UI->>Store: User clicks "Structure Note" or sends Chat
    Store->>Bridge: invoke("ai_inline_action") or Channel("ai_chat_stream")
    Bridge->>Rust: Typed IPC payload (snake_case)
    Rust->>AI: POST /v1/chat/completions (enable_thinking: false)
    AI-->>Rust: Stream SSE deltas / JSON completion
    Rust->>Rust: strip_think_tags() + guard_structured_output()
    Rust-->>UI: Validated Markdown / Stream Delta events
    UI->>Store: Apply TipTap update + push PageHistoryStack
    Store->>Bridge: update_page (450ms debounced autosave)
    Bridge->>Rust: Write page JSON + plain_text
    Rust->>DB: Update pages + trigger pages_fts rebuild
```

---

## 2. Frontend Layer (`src/`)

### Entry, Theme & Shell
- **`index.html` & `src/main.tsx`:** Reads `localStorage.getItem('luminaflow-theme')` before React hydration to apply the `.dark` class without flicker.
- **`src/styles/tokens.css` & `tailwind.config.ts`:** Semantic CSS custom properties for Light (`#F8FAFC` / `#FFFFFF`), Dark (`#141413` / `#1B1B1A`), and Prism accents (`--prism-indigo: #4F46E5`, `--prism-cyan: #22D3EE`, `--prism-starlight: #E0F2FE`).
- **`src/App.tsx`:** Hydrates settings, binds global `Ctrl/Cmd+K` (Command Palette), `Ctrl/Cmd+J` (AI Slide-Over), and `Escape`, and renders `<LeftRail />` + the active workspace (`notes`, `todo`, `chat`, `settings`).

### Zustand Stores (`src/stores/`)
| Store | File | Responsibilities |
|---|---|---|
| `useAppStore` | `src/stores/useAppStore.ts` | Active mode, `system`/`dark`/`light` theme sync (`matchMedia` listener), settings hydration, AI status (`idle`/`thinking`/`streaming`), modal/panel toggles |
| `useNotesStore` | `src/stores/useNotesStore.ts` | Notebook/section/page trees, debounced `450ms` autosave with `navigationSeq` race guard, FTS5 search, tag filters, Trash/restore, inline AI calls, export |
| `useTodoStore` | `src/stores/useTodoStore.ts` | Tactical List & Kanban state, Smart Views (`inbox`, `today`, `upcoming`, `all`, `logbook`, `trash`), subtasks, 6s completion undo toast, soft-delete |
| `useAiStore` | `src/stores/useAiStore.ts` | Chat messages, streaming via Tauri `Channel` or browser `/llama-api` SSE, `[[ACTION:...]]` parsing, `ai://install-progress` events, external provider CRUD |

### Dual-Runtime IPC Bridge & Browser Fallbacks (`src/lib/`)
`src/lib/tauri.ts` detects `isTauriRuntime()` (`isTauri() || '__TAURI_INTERNALS__' in window`):
- **In Tauri Desktop Mode:** Invokes native Rust commands via `invoke()` and `Channel`. Currently wraps **`63` of the `70`** commands registered in `src-tauri/src/lib.rs` (the remaining `7` commands—`rename_tag`, `create_strategic_goal`, `update_strategic_goal`, `delete_strategic_goal`, `log_strategic_checkin`, `list_strategic_checkins`, and `get_strategic_goal_analytics`—exist in Rust and are slated for `T-003` UI wiring).
- **In Browser Preview (`npm run dev`):** Automatically falls back to:
  - `src/lib/notesFallback.ts` (`localStorage` key `luminaflow-notes-fallback` with BM25-like search & Markdown/JSON export)
  - `src/lib/todosFallback.ts` (in-memory task store)
  - Vite dev proxy (`vite.config.ts`: `/llama-api/*` → `http://127.0.0.1:11435/*`) for talking directly to a running local `llama-server`.

---

## 3. Rust Backend (`src-tauri/src/`)

`src-tauri/src/lib.rs` initializes plugins (`notification`, `shell`, `dialog`), opens `%APPDATA%\LuminaFlow\luminaflow.db`, auto-starts the local `llama-server` sidecar if installed and enabled, and registers **70 Tauri commands**:

| Module | Command Count | Core Responsibilities |
|---|---|---|
| `ai/` (`mod.rs`, `local_sidecar.rs`, `router.rs`, `prompts.rs`, `providers.rs`, `vault.rs`) | `18` | Sidecar lifecycle, model download/import, prompt templates, anti-hallucination guard, SSE streaming, circuit breaker, provider config, OS keyring |
| `notes/` (`mod.rs`, `export.rs`) | `31` | Notebook/section/page CRUD, 2-level subpage hierarchy & cycle guard, FTS5 search, tags, soft-delete trash/restore, JSON/GFM export |
| `todos/` (`commands.rs`, `tasks.rs`, `strategic.rs`, `types.rs`) | `19` | Tactical CRUD, smart views, subtasks, trash, strategic goals, cadence windows, pace computation, atomic `task_auto` `+1` check-ins |
| `db/` (`mod.rs`, `schema.sql`) | `2` | SQLite WAL connection pool, idempotent migrations, `get_settings` / `update_settings` validation |

---

## 4. SQLite + FTS5 Persistence (`src-tauri/src/db/schema.sql`)

LuminaFlow uses bundled SQLite (`rusqlite` `0.43`) configured with `journal_mode = WAL`, `foreign_keys = ON`, and `busy_timeout = 5000`.

### Schema Overview (15 Tables & Virtual Tables)
- **Notes Hierarchy:** `notebooks`, `sections`, `pages`, `pages_fts` (FTS5 virtual table with `unicode61 remove_diacritics 1`), `tags`, `page_tags`
  - **6 Synchronization Triggers** (`pages_ai`, `pages_au`, `pages_ad`, `page_tags_ai`, `page_tags_ad`, `tags_au`) keep `pages_fts` synced automatically on every edit or tag rename.
  - **Search Ranking:** `search_notes` sanitizes FTS5 queries (`sanitize_fts5_query`) and ranks results using `bm25(pages_fts, 0.0, 5.0, 1.0, 3.0)` (prioritizing titles, then tags, then body).
- **To-Do & Strategic Planning:** `strategic_goals`, `tasks`, `subtasks`, `task_tags`, `strategic_checkins`
  - Partial unique index `idx_checkins_task_auto` on `(task_id) WHERE source = 'task_auto' AND task_id IS NOT NULL` guarantees that completing a goal-linked task never double-credits progress.
- **AI & Settings:** `chat_sessions`, `chat_messages`, `local_models`, `app_settings`

---

## 5. Local AI Sidecar & Hybrid Router (`src-tauri/src/ai/`)

### Sidecar Lifecycle (`local_sidecar.rs`)
1. **Model Resolution (`resolve_builtin_model_path()`):**
   - First checks the repo/executable `models/<modelFilename>` directory (`models/Qwen3.5-0.8B-LuminaFlow-FT.gguf`), validating each candidate with `is_valid_gguf()` (verifies `GGUF` magic bytes and size `>= 1 MB`, safely rejecting unpulled `~134`-byte Git LFS pointer files).
   - Otherwise checks `%APPDATA%\LuminaFlow\models\`.
2. **One-Click Installer (`install_default_local_ai`):**
   - Queries GitHub's `ggml-org/llama.cpp` releases API, preferring `bin-win-vulkan-x64.zip` with automatic fallback to `bin-win-cpu-x64.zip`, extracts `llama-server.exe` + DLLs to `%APPDATA%\LuminaFlow\bin\`, and streams progress events on `ai://install-progress`.
   - Downloads the manifest model into `%APPDATA%\LuminaFlow\models\` if not already bundled locally.
3. **Process Launch & Cleanup:**
   - Spawns `llama-server.exe --host 127.0.0.1 --port 11435 -m <model> -c 4096 -ngl 99 --log-disable` (`CREATE_NO_WINDOW` on Windows).
   - `SidecarState::drop` kills and reaps the child process on exit, backed by `src-tauri/windows/installer-hooks.nsh` (`taskkill /F /IM "llama-server.exe" /T`) during upgrades/uninstalls.

### AI Router, External Providers & Security (`router.rs`, `providers.rs`, `vault.rs`)
- **Unified Routing (`route_and_stream` & `run_inline_once`):**
  1. Checks user-saved External API Providers in `%APPDATA%\LuminaFlow\ai_providers.json` (`openai_compat`, `gemini`, `anthropic`), streaming SSE directly in Rust via `reqwest`.
  2. Falls back to legacy provider IDs (`gemini`, `openrouter`, `nvidia_nim`, `grok`).
  3. Defaults to local `luminaflow` (`Qwen3.5-0.8B-LuminaFlow-FT.gguf`) or user-imported `local_custom` GGUFs via `http://127.0.0.1:11435/v1/chat/completions`, passing `chat_template_kwargs: { "enable_thinking": false }` for instant direct replies.
- **Resilience:** `CircuitBreaker` tracks per-provider errors and opens for `15s * failures` (capped at `120s`) after `2` consecutive failures.
- **Credential Vault (`vault.rs`):** Stores API keys in the OS Credential Manager (`keyring` service `"luminaflow"`) rather than SQLite. *(Note for contributors: `vault.rs` currently enforces `SUPPORTED_PROVIDERS = ["gemini", "openrouter", "nvidia_nim", "grok"]`, while `providers.rs` uses `provider_{id}` keys—see [CONTRIBUTING.md](../CONTRIBUTING.md#high-impact-contribution-opportunities) for extending custom keyring IDs.)*

---

## 6. Repository Directory Map

```text
Advanced to do app/
├── ai-manifest.json              # Brand metadata, bundled model filename & llama-server defaults
├── datasets/                     # Adaption Labs JSONL dataset (350 rows) & dataset card
├── docs/                         # Modular documentation & visual assets (SVGs, PNGs, GIF)
├── models/                       # Git LFS fine-tuned GGUF (Qwen3.5-0.8B-LuminaFlow-FT.gguf)
├── scripts/generate-icons.py     # Python Pillow squircle icon generator
├── src/
│   ├── components/               # LeftRail, CommandPalette, AiSlideOver, LuminaLogo
│   ├── features/                 # notes/ (FreestyleCanvas, TipTap, inkUtils), todo/, chat/, settings/
│   ├── stores/                   # Zustand state stores
│   ├── lib/                      # tauri.ts IPC + browser fallbacks + aiManifest.ts guard
│   └── __tests__/                # 11 Vitest files (41 tests)
├── src-tauri/
│   ├── src/                      # Rust backend (ai/, db/, notes/, todos/, lib.rs, error.rs)
│   ├── tests/                    # 3 Rust SQLite integration test suites (15 tests)
│   └── windows/                  # NSIS installer hooks
└── tests/e2e/                    # Playwright E2E harness & 207 specs (Tiers 1-4)
```
