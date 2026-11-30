# Setup, Running, Testing & Packaging

> [← Back to README](../README.md) · [Architecture](architecture.md) · [Contributing](../CONTRIBUTING.md)

This guide covers everything needed to clone, hydrate the Git LFS model, run LuminaFlow in desktop or browser preview mode, execute all automated test suites, and build a Windows installer.

---

## 1. Prerequisites

| Tool | Requirement | Notes |
|---|---|---|
| **Node.js & npm** | `18+` | Frontend build (`vite`), Vitest, and Playwright E2E |
| **Rust & Cargo** | Latest stable (`rustup`) | Required for `npm run tauri dev`, `cargo test`, and `npm run tauri build` |
| **Git LFS** | Required for bundled model | Pulls `models/Qwen3.5-0.8B-LuminaFlow-FT.gguf` (`~522 MB`) |
| **OS & GPU** | Windows 10/11 (WebView2) | Vulkan-capable GPU recommended (`-ngl 99`); automatic CPU fallback supported |

---

## 2. Clone & Hydrate the Fine-Tuned Model

```bash
git clone https://github.com/sGokulaKumaran/LuminaFlow.git
cd LuminaFlow

# Hydrate the fine-tuned Qwen 3.5 0.8B GGUF model via Git LFS
git lfs install
git lfs pull

# Install frontend dependencies
npm install
```

> **Why `git lfs pull` matters:** Without Git LFS hydration, `models/Qwen3.5-0.8B-LuminaFlow-FT.gguf` is only a `~134`-byte text pointer file. LuminaFlow's `is_valid_gguf()` check rejects pointer files safely, so pull LFS before launching or download the fallback model in **Settings → Download LuminaFlow AI**.

---

## 3. Running LuminaFlow

### Mode A: Full Native Desktop App (Recommended)
```bash
npm run tauri dev
```
What happens in desktop mode:
- Compiles the Rust backend (`src-tauri/`) and launches the Vite dev server on `http://localhost:1420`.
- Opens `%APPDATA%\LuminaFlow\luminaflow.db` (SQLite WAL + FTS5).
- Auto-starts `llama-server.exe` on `127.0.0.1:11435` if both the binary (`%APPDATA%\LuminaFlow\bin\llama-server.exe`) and valid GGUF model are present and `auto_start` is enabled.
- First time using local AI on a fresh machine? Open **Settings → LuminaFlow AI → Download LuminaFlow AI** once to fetch the latest Windows Vulkan/CPU `llama-server.exe` release from `ggml-org/llama.cpp`.

### Mode B: Fast Browser UI Preview
```bash
npm run dev
```
What happens in browser mode (`http://localhost:1420`):
- Uses `src/lib/notesFallback.ts` (`localStorage` key `luminaflow-notes-fallback`) and `src/lib/todosFallback.ts` (in-memory tasks) instead of SQLite.
- Proxies `/llama-api/*` → `http://127.0.0.1:11435/*` via `vite.config.ts`, so if `llama-server.exe` is already running locally, Chat and **Structure Note** still talk to your local Qwen 3.5 0.8B model.

---

## 4. Customizing `ai-manifest.json`

Developers can customize built-in local AI defaults globally via [`ai-manifest.json`](../ai-manifest.json):

```json
{
  "brandName": "LuminaFlow AI",
  "tagline": "Fast, private, built-in offline assistant",
  "modelFilename": "Qwen3.5-0.8B-LuminaFlow-FT.gguf",
  "downloadUrl": "https://huggingface.co/unsloth/Qwen3.5-0.8B-GGUF/resolve/main/Qwen3.5-0.8B-Q4_K_M.gguf",
  "sizeLabel": "~520 MB",
  "requirements": "4 GB+ RAM · Runs on CPU or auto-accelerates on GPU (Vulkan)",
  "runtime": {
    "port": 11435,
    "autoStart": true,
    "contextSize": 4096,
    "chatTemperature": 0.35,
    "structureTemperature": 0.15,
    "gpuLayers": 99
  }
}
```

- `port`: Local `llama-server` HTTP port (`11435` default; configurable in `app_settings` `>= 1024`).
- `structureTemperature`: Kept low (`0.15`) to minimize drift during 1-click note structuring.
- `gpuLayers`: Passed as `-ngl 99` to offload layers onto Vulkan GPU when available.

---

## 5. Testing & Quality Verification

LuminaFlow maintains **three verification layers**:

### 1. Rust Unit & SQLite Integration Tests (`29` Tests)
```bash
cargo test --manifest-path src-tauri/Cargo.toml
```
- **14 unit tests** in `src-tauri/src/` (`ai/local_sidecar.rs`, `ai/prompts.rs`, `ai/router.rs`, `db/mod.rs`, `notes/mod.rs`).
- **15 integration tests** across `db_integration.rs` (`5`), `notes_integration.rs` (`6`), and `todos_integration.rs` (`4`).

### 2. Frontend Type-Check, Build & Vitest (`41` Tests)
```bash
npm run build        # tsc --noEmit && vite build
npx vitest run       # 41 tests across 11 suites in src/__tests__/
```

### 3. Playwright End-to-End Suite (`207` Specs + `12` Harness Self-Tests)
Install E2E dependencies once (`tests/e2e/package.json`):
```bash
npm --prefix tests/e2e install
```
Run checks:
```bash
npm --prefix tests/e2e run typecheck
node tests/e2e/scripts/run-e2e.mjs --self-test  # 12 offline harness self-tests
node tests/e2e/scripts/run-e2e.mjs --list       # Lists all 207 E2E specs across Tiers 1-4
node tests/e2e/scripts/run-e2e.mjs              # Runs against built dist/ (run `npm run build` first)
```
Supported E2E runner flags (`node tests/e2e/scripts/run-e2e.mjs`):
- Default: tests built `dist/` preview on `http://127.0.0.1:4173`.
- `LUMINAFLOW_DEV=1`: targets Vite dev server on `http://127.0.0.1:1420`.
- `LUMINAFLOW_CDP_URL=<url>`: attaches to a live WebView2 CDP endpoint.
- `--mock` (`LUMINAFLOW_MOCK=1`): runs smoke tests against `MockAppServer`.

> **E2E Alignment Note:** The `12` offline harness self-tests (`--self-test`) pass cleanly today. The `207` Tier 1–4 specs in `tests/e2e/specs/` target an earlier IPC/UI mock contract (`tests/e2e/harness/tauri-ipc-mock.ts`) and are in progress of being updated to match the latest `src/` and `src-tauri/` APIs.

---

## 6. Building the Windows Installer (NSIS `.exe`)

```bash
npm run tauri build
```
- Runs `npm run build` (`tsc --noEmit && vite build`) and packages a `currentUser` NSIS installer configured in `src-tauri/tauri.conf.json`.
- Includes `src-tauri/windows/installer-hooks.nsh`, which cleanly terminates any running `llama-server.exe` process before installation or uninstallation.
