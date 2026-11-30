# LuminaFlow Built-In AI Model

This directory stores the fine-tuned offline **LuminaFlow AI** model tracked via **Git LFS** (`.gitattributes`: `models/*.gguf`).

## Bundled Fine-Tuned Artifact

- **File:** `Qwen3.5-0.8B-LuminaFlow-FT.gguf` (`547,308,480` bytes / `~522 MB`)
- **Base Model:** `unsloth/Qwen3.5-0.8B`
- **Quantization:** `Q4_K_M` GGUF
- **Training Dataset:** [`../datasets/unstructured_notes_to_json.jsonl`](../datasets/unstructured_notes_to_json.jsonl) (`350` pairs generated via [Adaption Labs](https://adaptionlabs.ai))
- **Runtime:** `llama.cpp` `llama-server` sidecar on `127.0.0.1:11435` (`-ngl 99` Vulkan GPU / CPU fallback, `ctx 4096`)

## How LuminaFlow Resolves Models

1. **Repository / Fork Development (`git lfs pull`):**
   - Run `git lfs pull` after cloning so `models/Qwen3.5-0.8B-LuminaFlow-FT.gguf` is hydrated rather than a `~134`-byte Git LFS pointer file.
   - LuminaFlow's `is_valid_gguf()` check (`src-tauri/src/ai/local_sidecar.rs`) verifies the `GGUF` magic bytes and minimum file size (`>= 1 MB`), then `bundled_model_path()` loads this file automatically without extra downloads.
2. **Standalone Production Builds:**
   - When the repository `models/` folder is absent, **Settings → Download LuminaFlow AI** fetches the model from `downloadUrl` in [`../ai-manifest.json`](../ai-manifest.json) into `%APPDATA%\LuminaFlow\models\`.
   - Note: `ai-manifest.json` currently sets `modelFilename` to `Qwen3.5-0.8B-LuminaFlow-FT.gguf` while its standalone fallback `downloadUrl` points to `unsloth/Qwen3.5-0.8B-GGUF` (`Qwen3.5-0.8B-Q4_K_M.gguf`). Point `downloadUrl` to your own Hugging Face release if distributing standalone installers with your custom weights.
3. **Custom Fine-Tuned Models:**
   - Drop any custom `.gguf` into `%APPDATA%\LuminaFlow\models\` or click **Settings → Custom Local Models → Import .gguf**.

## Related Guides

- [Fine-Tuning Qwen 3.5 0.8B on Colab (L4 GPU)](../docs/fine-tuning.md)
- [Adaption Labs Dataset Guide](../docs/adaption-labs.md)
