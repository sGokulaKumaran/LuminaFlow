# Contributing to LuminaFlow

Thank you for your interest in contributing to **LuminaFlow**! Whether you are fixing a bug, adding UI polish, improving cross-platform support, or expanding the fine-tuning dataset, this guide will help you orient quickly and ship clean pull requests.

---

## 🧭 Where to Orient First

Before making changes, skim these three files to understand the project boundaries:
1. **[docs/architecture.md](docs/architecture.md)** — How React, Zustand, Tauri v2 IPC, SQLite FTS5, and the `llama-server` sidecar connect.
2. **[docs/functions.md](docs/functions.md)** — Exact UI behaviors, keyboard shortcuts, and canvas invariants.
3. **[TICKETS.md](TICKETS.md)** — Milestone history (`T-001` through `T-002E` checked off; `T-005`–`T-007` implemented in code across `src-tauri/src/ai/` and `src/features/{chat,settings}/` though still unchecked in `TICKETS.md`) and active roadmap (`T-003`, `T-004`, `T-008`).

### Key Repository Boundaries

| Directory | Responsibility |
|---|---|
| `src/features/` | Feature workspaces (`notes/`, `todo/`, `chat/`, `settings/`) |
| `src/components/` | Shared chrome (`LeftRail.tsx`, `CommandPalette.tsx`, `AiSlideOver.tsx`, `LuminaLogo.tsx`) |
| `src/stores/` | Zustand state (`useAppStore`, `useNotesStore`, `useTodoStore`, `useAiStore`) |
| `src/lib/` | Typed Tauri IPC bridge (`tauri.ts`), browser fallbacks (`notesFallback.ts`, `todosFallback.ts`), AI manifest & anti-hallucination guard (`aiManifest.ts`) |
| `src-tauri/src/` | Rust backend (`ai/`, `db/`, `notes/`, `todos/`, `lib.rs`, `error.rs`) |
| `datasets/` | Adaption Labs JSONL dataset (`unstructured_notes_to_json.jsonl`) |
| `models/` | Git LFS-tracked fine-tuned GGUF (`Qwen3.5-0.8B-LuminaFlow-FT.gguf`) |
| `tests/e2e/` | Playwright E2E specs (`207` specs across Tiers 1–4 + `12` harness self-tests) |

---

## 🌟 High-Impact Contribution Opportunities

Looking for a meaningful place to start? These areas have clear scope and high impact:

1. **Strategic Plan UI & Visual Graphs (`T-003`)**
   - **What's already built:** The Rust backend (`src-tauri/src/todos/strategic.rs`), SQLite tables (`strategic_goals`, `strategic_checkins`), automatic `+1` completion check-ins (`tasks.rs`), and 7 Tauri commands (`create_strategic_goal`, `get_strategic_goal_analytics`, etc.) are already implemented and tested.
   - **What's needed:** Wire the missing wrappers in `src/lib/tauri.ts`, add browser fallback support in `src/lib/todosFallback.ts`, and replace the `strategic-placeholder` view in `src/features/todo/TodoWorkspace.tsx` with cadence cards, check-in modals, and progress heatmaps.
2. **Windows System Tray & Notification Scheduler (`T-004`)**
   - **What's already built:** `due_soon_minutes`, `quiet_hours_enabled`, `quiet_hours_start`, and `quiet_hours_end` are already validated in Rust (`src-tauri/src/db/mod.rs`) and editable in `SettingsWorkspace.tsx`.
   - **What's needed:** Implement `src-tauri/src/tray.rs` and background due-soon / quiet-hours notification polling using `tauri-plugin-notification`.
3. **Cross-Platform `llama-server` Sidecar (`macOS` / `Linux`)**
   - Currently `src-tauri/src/ai/local_sidecar.rs` targets `llama-server.exe` and Windows `bin-win-vulkan-x64.zip` / `bin-win-cpu-x64.zip` release assets. Adding `#[cfg(target_os = ...)]` asset resolution for macOS (Metal) and Linux (Vulkan/CPU) will unlock full cross-platform desktop support.
4. **Custom Keyring Entry Alignment (`src-tauri/src/ai/vault.rs`)**
   - Preset keys (`gemini`, `openrouter`, `nvidia_nim`, `grok`) are validated against `SUPPORTED_PROVIDERS` in `vault.rs`. Extending `vault.rs` to safely allow `provider_*` entries from `providers.rs` ensures custom external API keys persist cleanly in the OS Credential Manager.
5. **Dataset Expansion & Multi-Style Fine-Tuning (`datasets/` & `docs/fine-tuning.md`)**
   - Add new high-quality JSONL subsets (e.g., meeting notes, study notes, action checklists, `[[ACTION:CREATE_TODO|...]]` tool-call pairs) curated via **Adaption Labs** and benchmark against `Qwen3.5-0.8B`.

---

## 🛠️ Development & PR Workflow

### 1. Fork & Setup
```bash
git clone https://github.com/<your-username>/LuminaFlow.git
cd LuminaFlow
git lfs install
git lfs pull
npm install
```

### 2. Create a Focused Branch & Follow Commit Conventions
Use descriptive branch prefixes:
- `feat/<short-topic>` — new features or UI enhancements
- `fix/<short-topic>` — bug fixes
- `docs/<short-topic>` — documentation or dataset cards
- `refactor/<short-topic>` — internal cleanup without behavior change

Write concise Conventional Commit messages (`feat(notes): ...`, `fix(ai): ...`, `docs(readme): ...`, `refactor(todos): ...`, `test(e2e): ...`).

### 3. Follow Code & Architectural Rules
- **Keep browser preview working:** Whenever you add or modify a Tauri command in `src/lib/tauri.ts`, provide a corresponding browser fallback (`notesFallback.ts` / `todosFallback.ts` / `localStorage`) so `npm run dev` and Vitest stay functional outside the Tauri shell.
- **Keep AI outputs faithful:** Changes touching note structuring prompts or post-processing must preserve existing content and pass `guard_structured_output` tests in both Rust (`src-tauri/src/ai/prompts.rs`) and TypeScript (`src/lib/aiManifest.ts`).
- **Protect page-level Undo/Redo:** Any new canvas mutation in `FreestyleCanvas.tsx` should push onto `pageHistoryStacks` so `Ctrl+Z` / `Ctrl+Y` stays consistent across text containers, ink strokes, and shapes.
- **Avoid committing binaries outside Git LFS:** Any `.gguf` file must go under `models/` (tracked by `.gitattributes`). Never commit API keys, `%APPDATA%` files, or `tests/e2e/test-results/` artifacts.

---

## ✅ Pre-PR Verification Checklist

Before opening a Pull Request, run the verification suite locally:

```bash
# 1. TypeScript type-check & production Vite bundle
npm run build

# 2. Frontend Vitest suite (41 tests)
npx vitest run

# 3. Rust unit & SQLite integration tests (29 tests)
cargo test --manifest-path src-tauri/Cargo.toml

# 4. Playwright E2E harness check & typecheck
npm --prefix tests/e2e run typecheck
node tests/e2e/scripts/run-e2e.mjs --self-test
```

If your PR modifies UI flows, run the Playwright harness self-tests (`node tests/e2e/scripts/run-e2e.mjs --self-test`, `12/12` passing) and include screenshots or a short recording in your PR description. *(Note: the `207` Tier 1–4 specs in `tests/e2e/specs/` target an earlier IPC/UI contract in `tests/e2e/harness/tauri-ipc-mock.ts` and are being aligned with the current implementation.)*

---

## 📬 Pull Request Template Guidelines

When submitting your PR, please include:
1. **Summary:** What changed and why.
2. **Scope:** Frontend (`src/`), Rust backend (`src-tauri/`), Dataset/Model (`datasets/`, `models/`), or Docs (`docs/`).
3. **Verification:** Exact commands run (`npm run build`, `vitest`, `cargo test`, E2E) and observed pass counts.
4. **Screenshots / Recordings:** Visual proof for any UI changes.
