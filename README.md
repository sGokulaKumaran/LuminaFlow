<div align="center">

<img src="docs/assets/luminaflow-hero.svg" alt="LuminaFlow — Illuminating raw thoughts and smoothly guiding them into structured plans" width="100%" />

# ✨ LuminaFlow

### Local-first freestyle notebook, tactical to-do planner, and built-in fine-tuned AI — **100% private, 100% offline.**

[![Tauri v2](https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white)](https://v2.tauri.app/)
[![Rust Backend](https://img.shields.io/badge/Rust-Backend-000000?logo=rust)](src-tauri/Cargo.toml)
[![React + TypeScript](https://img.shields.io/badge/React_18-TypeScript-61DAFB?logo=react&logoColor=black)](package.json)
[![SQLite + FTS5](https://img.shields.io/badge/SQLite-FTS5_BM25-003B57?logo=sqlite)](src-tauri/src/db/schema.sql)
[![llama.cpp Vulkan](https://img.shields.io/badge/llama.cpp-Vulkan_GPU-4F46E5)](src-tauri/src/ai/local_sidecar.rs)
[![Qwen 3.5 0.8B](https://img.shields.io/badge/Model-Qwen_3.5_0.8B_FT-22D3EE)](models/README.md)
[![Tests](https://img.shields.io/badge/Tests-70_Unit%2FInt_%2B_207_E2E-10B981)](docs/setup.md#5-testing--quality-verification)
[![MIT License](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

</div>

---

## 💡 What is LuminaFlow?

The name **LuminaFlow** reflects the exact experience the app is engineered to deliver:

- **Lumina** combines the ideas of **light and clarity** — illuminating messy brain dumps, scattered meeting notes, and half-formed ideas so what matters stands out immediately.
- **Flow** represents **continuous, effortless progress** — turning captured thoughts into clean outlines, actionable checklists, and scheduled tasks without interrupting your momentum or sending private thoughts to external servers.

Together, **LuminaFlow illuminates raw thoughts and smoothly guides them into structured plans.**

Most modern "AI workspace" tools force a trade-off: cloud dependency, API keys, recurring subscriptions, and sending sensitive notes to third-party servers. **LuminaFlow** bundles a custom fine-tuned **Qwen 3.5 0.8B** GGUF model directly inside the repository (`models/Qwen3.5-0.8B-LuminaFlow-FT.gguf`) and runs it locally via a `llama.cpp` (`llama-server`) sidecar with Vulkan GPU acceleration and automatic CPU fallback.

---

## 🎬 Product Demo

<div align="center">
  <img src="docs/assets/demo-luminaflow.gif" alt="LuminaFlow end-to-end demo: messy note -> Structure Note -> Ctrl+J AI Slide-Over -> Kanban To-Do" width="92%" />
</div>

> **Write chaos. Click once. Keep full control.** Every AI structuring pass runs in-place on your canvas and is completely undoable with `Ctrl+Z` (`100`-step unified page history).

### Before & After: 1-Click Local Note Structuring

<div align="center">
  <img src="docs/assets/note-structuring-before-after.png" alt="Before and after 1-click Structure Note powered by fine-tuned Qwen 3.5 0.8B" width="96%" />
</div>

---

## 📚 Documentation Hub (Sub-Guides)

Rather than crowding everything into a single wall of text, LuminaFlow's documentation is organized into focused guides. Click any guide below to explore:

| Guide | What You Will Learn |
|---|---|
| **[📝 Functions & Mechanisms](docs/functions.md)** | Deep walkthrough of OneNote-style notebooks, Freestyle Canvas, Bezier Ink & Shapes, TipTap blocks, Tactical To-Dos, 4 AI structuring styles, Anti-Hallucination Guard, and keyboard shortcuts. |
| **[🏗️ System Architecture](docs/architecture.md)** | Frontend React/Zustand stores, Tauri v2 IPC (`70` Rust commands / `63` UI wrappers), SQLite WAL + 15-table FTS5 schema, `llama-server` sidecar lifecycle, circuit breaker, and OS keyring vault. |
| **[🧪 Adaption Labs Dataset Guide](docs/adaption-labs.md)** | How **[Adaption Labs](https://adaptionlabs.ai)** (*Invent a Dataset*) structured raw messy thoughts into `datasets/unstructured_notes_to_json.jsonl` (`350` rows, `1,060` items, `72` categories) and why data curation makes a `0.8B` model shine. |
| **[🧠 Model & Colab Fine-Tuning](docs/fine-tuning.md)** | Complete **Qwen 3.5 0.8B** fine-tuning recipe on **Google Colab** (`Python 3`, **L4 GPU**), full Unsloth + TRL `SFTTrainer` code, `Q4_K_M` GGUF export, `models/` Git LFS setup, and `ai-manifest.json` configuration. |
| **[⚙️ Setup, Running & Testing](docs/setup.md)** | Prerequisites, `git lfs pull`, running native Tauri vs Vite browser preview, running all `29` Rust + `41` Vitest + `207` Playwright E2E specs, and building the Windows NSIS `.exe` installer. |
| **[🤝 Contributing & PR Guide](CONTRIBUTING.md)** | Repo orientation, good first PR opportunities (`T-003` Strategic Plan UI, `T-004` Tray/Scheduler, cross-platform sidecar), commit conventions, and pre-PR checks. |
| **[📦 Dataset Card](datasets/README.md)** | Schema, verified distribution stats, and sample records for `datasets/unstructured_notes_to_json.jsonl`. |
| **[🤖 Bundled Model Card](models/README.md)** | Git LFS tracking, `ai-manifest.json` fallback behavior, and custom `.gguf` import details. |

---

## ✨ Visual Workspace Tour

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>📝 OneNote-Style Freestyle Notes &amp; Ink</strong><br/>
      Notebooks → Sections → 2-level Pages, draggable &amp; 8-direction resizable containers, Bezier pens/highlighters, Lasso &amp; Shapes, FTS5 search.<br/><br/>
      <img src="docs/assets/notes-freestyle-dark.png" alt="LuminaFlow Freestyle Notes Canvas and Ink Tools" width="100%" />
    </td>
    <td width="50%" valign="top">
      <strong>✅ Tactical To-Dos (List &amp; Kanban)</strong><br/>
      Smart Views (<code>Inbox</code>, <code>Today</code>, <code>Upcoming</code>, <code>All Tasks</code>, <code>Logbook</code>, <code>Trash</code>), P1–P4 priorities, subtasks, drag-and-drop Kanban, 6s undo toast.<br/><br/>
      <img src="docs/assets/todo-kanban-list.png" alt="LuminaFlow To-Do Kanban Board" width="100%" />
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>⚡ <code>Ctrl+J</code> AI Slide-Over &amp; Action Proposals</strong><br/>
      Context-aware assistant that reads your active note, responds privately offline, and emits 1-click <code>Create To-Do</code> &amp; <code>Insert into Note</code> actions.<br/><br/>
      <img src="docs/assets/ai-chat-slideover.png" alt="LuminaFlow Ctrl+J AI Slide-Over" width="100%" />
    </td>
    <td width="50%" valign="top">
      <strong>🔧 Built-In Model, Custom GGUFs &amp; External APIs</strong><br/>
      Use bundled <code>Qwen3.5-0.8B-LuminaFlow-FT.gguf</code> offline, import any custom <code>.gguf</code>, or plug in Gemini, Anthropic, OpenAI, Groq, DeepSeek, or Ollama.<br/><br/>
      <img src="docs/assets/settings-local-ai.png" alt="LuminaFlow Settings and Local AI" width="100%" />
    </td>
  </tr>
</table>

---

## 🏗️ Architecture at a Glance

<div align="center">
  <img src="docs/assets/architecture-flow.svg" alt="LuminaFlow System Architecture" width="100%" />
</div>

| Layer | Technologies & Implementation |
|---|---|
| **Desktop Shell** | Tauri v2 (`src-tauri/tauri.conf.json`), NSIS Windows installer hooks (`src-tauri/windows/installer-hooks.nsh`) |
| **Frontend UI** | React 18, TypeScript, Tailwind CSS (`src/styles/tokens.css`), Framer Motion, Lucide React |
| **Rich Editor & Canvas** | TipTap `2.27.3` (16 `/` commands, callouts, tables, lowlight code blocks, task lists) + custom Freestyle Canvas & Bezier Ink engine |
| **State & Dev Bridge** | 4 Zustand stores + `src/lib/tauri.ts` (`63` typed IPC wrappers with full browser fallback & Vite `/llama-api` proxy) |
| **Rust Core & Storage** | Rust 2021, SQLite (`rusqlite` bundled, WAL mode, 15 tables, 6 FTS5 triggers, BM25 ranking), OS Keyring (`keyring`) |
| **Local Inference** | `llama.cpp` `llama-server` sidecar (`127.0.0.1:11435`), Vulkan GPU offload (`-ngl 99`) with CPU fallback, `enable_thinking: false` |
| **Fine-Tuned Model** | `models/Qwen3.5-0.8B-LuminaFlow-FT.gguf` (`Q4_K_M`, `~522 MB`), fine-tuned on Colab L4 GPU with Adaption Labs data |

→ **Read the full breakdown:** [System Architecture Guide](docs/architecture.md)

---

## 🧠 AI Model, Adaption Labs & Colab Fine-Tuning

<div align="center">
  <img src="docs/assets/ai-pipeline.svg" alt="LuminaFlow AI Training and Local Deployment Pipeline" width="100%" />
</div>

1. **Dataset Engineering ([Adaption Labs](https://adaptionlabs.ai)):** Messy, real-world notes, chat snippets, and brain dumps were structured using Adaption Labs' **Invent a Dataset** workflow into `datasets/unstructured_notes_to_json.jsonl` (`350` verified prompt–completion pairs, `1,060` structured items, `72` categories). → [Read `docs/adaption-labs.md`](docs/adaption-labs.md)
2. **LoRA Fine-Tuning (Google Colab `Python 3` + `L4 GPU`):** Base model `unsloth/Qwen3.5-0.8B` was fine-tuned with Unsloth + TRL `SFTTrainer` (`r=16`, `3` epochs, `adamw_8bit`) and exported to `Q4_K_M` GGUF into `models/Qwen3.5-0.8B-LuminaFlow-FT.gguf` (tracked via Git LFS). → [Read `docs/fine-tuning.md`](docs/fine-tuning.md)
3. **Safe On-Device Execution:** At runtime, LuminaFlow's Rust backend (`src-tauri/src/ai/prompts.rs`) pairs the fine-tuned model with 4 structuring prompts (`Clean Outline`, `Meeting Notes`, `Study Notes`, `Action Checklist`) and a deterministic **Anti-Hallucination Guard** (`guard_structured_output`) that falls back to verbatim grouping if token recall drops below `60%`.

---

## ⚡ Quick Start

### Prerequisites
- **Node.js** `18+` and **npm**
- **Rust toolchain** (`rustup` / `cargo`) — required for full desktop mode (`npm run tauri dev`)
- **Git LFS** — required to pull the bundled fine-tuned `.gguf` model (`~522 MB`)
- **Windows 10/11** (WebView2; Vulkan-capable GPU recommended, CPU fallback works automatically)

### 1. Clone & Pull the Fine-Tuned Model
```bash
git clone https://github.com/sGokulaKumaran/LuminaFlow.git
cd LuminaFlow
git lfs install
git lfs pull
```

> **Note on `models/` vs `ai-manifest.json`:** Cloning with `git lfs pull` hydrates the fine-tuned `models/Qwen3.5-0.8B-LuminaFlow-FT.gguf` locally so LuminaFlow detects and uses it immediately (`bundled_model_path()`). In standalone builds where the repo `models/` folder is absent, **Settings → Download LuminaFlow AI** falls back to `downloadUrl` in `ai-manifest.json` (currently pointing to base `unsloth/Qwen3.5-0.8B-GGUF`) unless customized.

### 2. Install & Run
```bash
npm install

# Option A: Full native desktop app (SQLite + Keyring + llama-server sidecar)
npm run tauri dev

# Option B: Fast browser UI preview (localStorage fallbacks + /llama-api proxy to :11435)
npm run dev
```

→ **Detailed instructions, `llama-server.exe` setup, and testing commands:** [Setup & Development Guide](docs/setup.md)

---

## 📊 Implementation Status & Roadmap

LuminaFlow is actively developed with clear separation between shipped features and upcoming milestones (tracked in [TICKETS.md](TICKETS.md)):

| Area | Current Status | Details |
|---|---|---|
| **OneNote-Style Notes, Ink & Export** | ✅ Implemented | 3-pane hierarchy, Freestyle Canvas, TipTap `2.27.3`, Bezier Ink, Lasso, Shapes, FTS5 search, Trash, MD/JSON export |
| **Tactical To-Dos (List & Kanban)** | ✅ Implemented | Smart Views (`Inbox`, `Today`, `Upcoming`, `All`, `Logbook`, `Trash`), subtasks, P1–P4, drag-and-drop Kanban, 6s undo |
| **Built-In Offline AI & External APIs** | ✅ Implemented | `llama-server` Vulkan/CPU sidecar, `Qwen3.5-0.8B-LuminaFlow-FT.gguf`, 4 structuring styles, Chat, `Ctrl+J`, 11 API presets |
| **Strategic Goals & Analytics Backend** | 🔧 Backend Ready / UI Roadmap (`T-003`) | SQLite tables (`strategic_goals`, `strategic_checkins`), atomic `+1` task auto-check-ins, and pace analytics exist in Rust (`src-tauri/src/todos/strategic.rs`); visual dashboard UI is planned in `T-003` |
| **Windows System Tray & Scheduler** | 🗺️ Roadmap (`T-004`) | `Due-Soon` & `Quiet Hours` preferences are persisted in Settings/SQLite; background tray & OS notification scheduler are planned in `T-004` |
| **Cross-Platform Sidecar & Packaging** | 🗺️ Roadmap (`T-008`+) | Windows NSIS config is present (`src-tauri/tauri.conf.json`); full installer verification and macOS/Linux sidecar binaries welcome contributions |

---

## 🧪 Verification Summary

```bash
cargo test --manifest-path src-tauri/Cargo.toml   # 29 Rust tests (14 unit + 15 integration)
npx vitest run                                    # 41 frontend tests across 11 suites
npm run build                                     # TypeScript check + Vite production build
node tests/e2e/scripts/run-e2e.mjs --list         # 207 Playwright E2E specs (+ 12 harness self-tests)
```

---

## 🤝 Contributing & License

Contributions, bug reports, dataset expansions, and PRs are warmly welcomed!
Please read **[CONTRIBUTING.md](CONTRIBUTING.md)** for repository conventions, high-impact starter tasks, and the pre-PR test checklist.

Licensed under the **[MIT License](LICENSE)**.
