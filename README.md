<div align="center">

# ✨ LuminaFlow

### Your notes, your tasks, your AI — **100% private, 100% offline.**

A OneNote-style freeform notebook and smart to-do planner with a **built-in on-device AI assistant** that structures messy notes, plans your work, and chats with you — with **no cloud, no API key, no internet.**

![Tauri](https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-backend-000000?logo=rust)
![React](https://img.shields.io/badge/React-TypeScript-61DAFB?logo=react&logoColor=black)
![SQLite](https://img.shields.io/badge/SQLite-local%20storage-003B57?logo=sqlite)
![llama.cpp](https://img.shields.io/badge/llama.cpp-Vulkan%20GPU-8A2BE2)
![Offline](https://img.shields.io/badge/AI-100%25%20offline-success)
![Tests](https://img.shields.io/badge/tests-65%20passing-brightgreen)

</div>

---

## 📌 Table of Contents
1. [The Problem](#-the-problem)
2. [Our Solution](#-our-solution)
3. [Highlights for Judges](#-highlights-for-judges)
4. [Features](#-features)
5. [Meet LuminaFlow AI](#-meet-luminaflow-ai)
6. [Architecture](#-architecture)
7. [Getting Started](#-getting-started)
8. [How to Use](#-how-to-use)
9. [Quality & Testing](#-quality--testing)
10. [Roadmap](#-roadmap)

---

## 🎯 The Problem
Most "AI note apps" upload your private thoughts, meetings, and plans to someone else's server. They need an account, an API key, a subscription, and a stable connection. Messy notes stay messy, and planning stays manual.

## 💡 Our Solution
**LuminaFlow** bundles a small but capable language model **inside the app**. It runs locally through `llama.cpp`, accelerated on your GPU, so you get AI structuring, planning, and chat **privately and offline**, on an ordinary gaming laptop.

> Type chaos. Click once. Get a clean, structured note, and `Ctrl+Z` brings the original back.

## 🏆 Highlights for Judges

| | |
|---|---|
| 🔒 **Privacy-first** | All AI inference happens on-device. Zero network calls for AI. |
| ⚡ **Fast on modest hardware** | Qwen 3.5 0.8B (Q4, ~530 MB) on an RTX 3050 Laptop (4 GB): **~1.6 s** to structure a note. |
| 🧠 **Real AI utility, not a gimmick** | One-click note structuring in 4 styles, planning, chat, and to-do creation. |
| 🛡️ **Safe by design** | Structuring is in-place and fully undoable; drawings and shapes are preserved. |
| 🦀 **Solid engineering** | Rust + Tauri v2 backend, SQLite persistence, typed React frontend. |
| ✅ **Tested** | 25 Rust tests + 40 frontend tests, plus a type-checked production build. |
| 🧩 **Graceful fallback** | Vulkan GPU build with automatic CPU fallback. |

---

## 🚀 Features

### 📝 Freeform Notes (OneNote-style)
- Notebooks → Sections → Pages with a freeform canvas.
- Draggable, 8-direction resizable text containers, double-click auto-fit, auto-growing canvas.
- Rich text (TipTap): headings, bold/italic/underline/strike, inline code, text colour, multi-colour highlighter, font size, alignment, checklists.
- Floating mini-toolbar on text selection.
- **Ink toolbox:** pen, highlighter, stroke and point eraser, lasso select, shapes, smooth Bezier strokes.
- Paper styles and page colours.
- Unified page-level **Undo / Redo** (`Ctrl+Z` / `Ctrl+Y`).

### ✅ To-Dos & Planning
- Task lists with priorities, due dates and completion tracking.
- Create to-dos directly from AI chat suggestions.

### 🤖 Built-in AI
- **Structure Note:** one click, in place, 4 styles.
- **Private chat** with an assistant that knows it is *LuminaFlow*.
- **Planning help:** goals → steps → to-dos.
- **Inline AI** via the selection toolbar or `Ctrl+J`.
- **Settings:** connect, configure and test the model.

---

## 🧠 Meet LuminaFlow AI

| | |
|---|---|
| **Model** | Qwen 3.5 0.8B, `Q4_K_M` GGUF (~530 MB) |
| **Runtime** | `llama.cpp` `llama-server` sidecar, Vulkan GPU build (`-ngl 99`), CPU fallback |
| **Connectivity** | Fully offline after the one-time local install |
| **Identity** | Always introduces itself as **LuminaFlow**, the app's private built-in assistant |

### Structuring styles
| Style | Output |
|---|---|
| **Clean Outline** (default) | `## Headings`, **bold** lead-ins, bullets, `- [ ]` checkboxes |
| **Meeting Notes** | Attendees, decisions, action items |
| **Study Notes** | Key concepts, definitions, review questions |
| **Action Checklist** | Pure actionable checklist |

### Model adaptation & dataset
> **✍️ TODO (author to complete before submission):** Describe the adaptation dataset: name/source, size, how it was created, format, training method (e.g. LoRA), and measured results. *Only state what was actually done. Judges will ask.*

What is implemented in this repository today:
- A curated **system prompt** defining identity, tone and rules for notes, planning and chat (`src-tauri/src/ai/prompts.rs`).
- **Few-shot guided prompts** for each structuring style.
- Thinking mode disabled (`enable_thinking: false`) for fast, direct output.
- Markdown output converted to native TipTap nodes (`markdownToTipTap.ts`).

---

## 🏗️ Architecture

```mermaid
flowchart LR
    UI["React + TypeScript UI<br/>TipTap · Canvas · Chat"] --> Stores["Zustand Stores"]
    Stores -->|Tauri commands| Rust["Rust Backend (Tauri v2)"]
    Rust --> DB[("SQLite<br/>notes · todos · settings")]
    Rust --> AI["ai/ router · prompts · sidecar"]
    AI -->|HTTP 127.0.0.1:11435| LLM["llama-server<br/>Qwen 3.5 0.8B · Vulkan GPU"]
```

| Layer | Tech |
|---|---|
| Desktop shell | Tauri v2 |
| Backend | Rust, SQLite |
| Frontend | React, TypeScript, Tailwind, TipTap, Zustand |
| Local AI | llama.cpp (Vulkan), Qwen 3.5 0.8B GGUF |

---

## ⚙️ Getting Started

**Prerequisites:** Node.js 18+, Rust toolchain, Windows (Vulkan-capable GPU recommended; CPU works too).

```bash
npm install
npm run tauri dev     # full desktop app
npm run dev           # browser preview (proxies /llama-api to the local model)
```

Install the local AI once from **Settings → Local AI** (downloads the model and runtime). After that, everything runs offline.

## 🧭 How to Use

1. **Create** a notebook, section and page. Type or draw freely.
2. **Dump messy thoughts**, then click **Structure Note**. Use the ▾ arrow to pick a style. Press `Ctrl+Z` to undo.
3. **Open Chat** to ask questions or plan. Use **Create To-Do** or **Insert into note** on replies.
4. **Select text** and use the floating toolbar or `Ctrl+J` for inline AI actions.

## 🧪 Quality & Testing

```bash
cargo test --manifest-path src-tauri/Cargo.toml   # 25 Rust tests
npx vitest run                                    # 40 frontend tests
npm run build                                     # type-check + production build
```

## 🗺️ Roadmap
- Strategic plan UI and visual graphs
- Windows tray and notification scheduler
- NSIS installer packaging
- Optional cloud AI providers (the local model stays the default)

---

<div align="center">

**Built for the hackathon with ❤️ — private AI that belongs to you.**

</div>
