# Fine-Tuning Qwen 3.5 0.8B on Google Colab

> [← Back to README](../README.md) · [Adaption Labs Dataset Guide](adaption-labs.md) · [Bundled Model Card](../models/README.md)

This guide explains the exact model specifications, Google Colab hardware setup, training code, and GGUF conversion pipeline used to produce **`models/Qwen3.5-0.8B-LuminaFlow-FT.gguf`**, so any contributor can reproduce or customize the model for their own workflows.

<div align="center">
  <img src="assets/ai-pipeline.svg" alt="LuminaFlow Fine-Tuning and Deployment Pipeline" width="100%" />
</div>

---

## 1. Model & Colab Runtime Specifications

| Component | Specification |
|---|---|
| **Base Model** | `unsloth/Qwen3.5-0.8B` |
| **Output Artifact** | `models/Qwen3.5-0.8B-LuminaFlow-FT.gguf` (`Q4_K_M`, `547,308,480` bytes / `~522 MB`) |
| **Training Dataset** | [`datasets/unstructured_notes_to_json.jsonl`](../datasets/unstructured_notes_to_json.jsonl) (`350` rows, `1,060` items) |
| **Fine-Tuning Framework** | `unsloth` + Hugging Face `trl` (`SFTTrainer` / `SFTConfig`), `transformers`, `datasets`, `accelerate` |
| **Colab Runtime Type** | **Python 3** |
| **Colab Hardware Accelerator** | **NVIDIA L4 GPU** |
| **Colab Runtime Version** | **Latest** |
| **Fine-Tuning Method** | LoRA (`r=16`, `lora_alpha=16`, `load_in_4bit=False`, `max_seq_length=2048`) |

---

## 2. Step-by-Step Colab Training Code

### Step 1: Configure Colab Runtime & Upload Dataset
1. Open [Google Colab](https://colab.research.google.com/) and create a new notebook.
2. Go to **Runtime → Change runtime type**:
   - **Runtime type:** `Python 3`
   - **Hardware accelerator:** `L4 GPU`
   - **Runtime version:** `Latest`
3. Upload [`datasets/unstructured_notes_to_json.jsonl`](../datasets/unstructured_notes_to_json.jsonl) to `/content/unstructured_notes_to_json.jsonl` (via the Colab Files sidebar or `files.upload()`).

### Step 2: Run the Exact Fine-Tuning Script

This is the exact training script used for LuminaFlow on Colab (`L4 GPU`):

```python
%%capture
!pip install --upgrade unsloth trl transformers datasets accelerate

import json
from datasets import Dataset
from unsloth import FastLanguageModel

JSON_PATH = "/content/unstructured_notes_to_json.jsonl"  # Corrected file path

model, tokenizer = FastLanguageModel.from_pretrained(
    model_name="unsloth/Qwen3.5-0.8B",
    max_seq_length=2048,
    load_in_4bit=False,
    use_gradient_checkpointing="unsloth",
)

model = FastLanguageModel.get_peft_model(
    model,
    r=16,
    lora_alpha=16,
    lora_dropout=0,
    bias="none",
    target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
    random_state=3407,
)

# Read JSONL file line-by-line
raw_data = []
with open(JSON_PATH, "r", encoding="utf-8") as f:
    for line in f:
        line = line.strip()
        if line:
            try:
                raw_data.append(json.loads(line))
            except json.JSONDecodeError:
                continue

IN_KEYS = ("prompt", "instruction", "input", "text", "note", "enhanced_prompt")
OUT_KEYS = ("completion", "response", "output", "json", "target", "enhanced_completion")

formatted_rows = []
for item in raw_data:
    if not isinstance(item, dict):
        continue
    inp = next((item[k] for k in IN_KEYS if k in item and item[k] is not None), None)
    out = next((item[k] for k in OUT_KEYS if k in item and item[k] is not None), None)
    if inp is not None and out is not None:
        messages = [
            {"role": "user", "content": inp if isinstance(inp, str) else json.dumps(inp, ensure_ascii=False)},
            {"role": "assistant", "content": out if isinstance(out, str) else json.dumps(out, ensure_ascii=False)},
        ]
        text = tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=False)
        formatted_rows.append({"text": text})

dataset = Dataset.from_list(formatted_rows)
print("Formatted rows:", len(dataset))
if len(dataset) > 0:
    print("Sample:\n", dataset[0]["text"][:400])
else:
    print("Dataset is empty. Please check if the keys in your JSONL match IN_KEYS and OUT_KEYS.")

from trl import SFTConfig, SFTTrainer

trainer = SFTTrainer(
    model=model,
    tokenizer=tokenizer,
    train_dataset=dataset,
    dataset_text_field="text",
    max_seq_length=2048,
    args=SFTConfig(
        per_device_train_batch_size=2,
        gradient_accumulation_steps=4,
        warmup_steps=5,
        num_train_epochs=3,
        learning_rate=2e-4,
        logging_steps=5,
        optim="adamw_8bit",
        weight_decay=0.01,
        lr_scheduler_type="linear",
        seed=3407,
        output_dir="outputs",
        report_to="none",
    ),
)

trainer.train()
```

### Understanding the Training Configuration
- **`load_in_4bit=False` on L4 GPU:** Because `Qwen3.5-0.8B` is compact (`0.8B` parameters) and the Colab L4 provides `24 GB` VRAM, full-precision LoRA fine-tuning fits effortlessly without 4-bit base quantization loss before final `Q4_K_M` export.
- **Flexible JSONL Schema Mapper (`IN_KEYS` / `OUT_KEYS`):** Automatically extracts `"enhanced_prompt"` and `"enhanced_completion"` from the Adaption Labs corpus (or standard `"prompt"` / `"instruction"` / `"completion"` / `"output"` keys for custom datasets).
- **Qwen Chat Template:** `tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=False)` formats every pair using Qwen's native chat tokens so `llama-server` matches training tokens at inference time.
- **Effective Batch Size & Schedule:** `per_device_train_batch_size=2` × `gradient_accumulation_steps=4` = effective batch size `8` across `3` epochs (`~132` optimizer steps on `350` rows) using `adamw_8bit` at `2e-4` learning rate with linear decay.

---

## 3. Exporting to Quantized GGUF (`Q4_K_M`)

After `trainer.train()` finishes, export the merged LoRA weights directly to `Q4_K_M` GGUF using Unsloth so `llama.cpp` (`llama-server.exe`) can run it locally on modest laptop GPUs or CPUs:

```python
# Merge LoRA adapters and export quantized GGUF (Q4_K_M)
model.save_pretrained_gguf(
    "luminaflow-ft",
    tokenizer,
    quantization_method="q4_k_m",
)
```

Download the generated `*.gguf` file from Colab (e.g. rename it to `Qwen3.5-0.8B-LuminaFlow-FT.gguf` or your custom name).

---

## 4. Loading Your Fine-Tuned Model into LuminaFlow

You have **three ways** to run your fine-tuned `.gguf` inside LuminaFlow:

### Option A: Replace or Bundle in `models/` (Repo Development)
1. Place the `.gguf` file inside the repository's `models/` folder:
   ```text
   models/Qwen3.5-0.8B-LuminaFlow-FT.gguf
   ```
2. Check [`ai-manifest.json`](../ai-manifest.json) (full schema and runtime fields documented in [Setup Guide §4](setup.md#4-customizing-ai-manifestjson)):
   - `bundled_model_path()` in `src-tauri/src/ai/local_sidecar.rs` automatically discovers `models/<modelFilename>` (`Qwen3.5-0.8B-LuminaFlow-FT.gguf`) and validates its `GGUF` magic bytes (`>= 1 MB`) before launching `llama-server.exe`.
   - If you fork LuminaFlow and distribute standalone installers without the repo `models/` directory, update `downloadUrl` in `ai-manifest.json` to point to your hosted Hugging Face `.gguf` release (otherwise standalone fallback downloads the base `unsloth/Qwen3.5-0.8B-Q4_K_M.gguf`).
3. Keep binary models tracked with Git LFS (`.gitattributes` already configures `models/*.gguf filter=lfs diff=lfs merge=lfs -text`).

### Option B: Import via Desktop UI (Zero Code Changes)
1. Launch LuminaFlow (`npm run tauri dev`).
2. Open **Settings → Custom Local Models (Optional)**.
3. Click **Import .gguf** and select your fine-tuned `.gguf` file (copied into `%APPDATA%\LuminaFlow\models\`), then click **Use Now** or switch to it directly from the Chat composer model selector.

### Option C: Drop Directly into `%APPDATA%\LuminaFlow\models\`
Click **Folder** under **Settings → Custom Local Models**, paste any `.gguf` model file, and restart or select it in the chat model switcher.
