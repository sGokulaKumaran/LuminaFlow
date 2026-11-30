# LuminaFlow Fine-Tuning Dataset

This directory contains the fine-tuning dataset used to train **LuminaFlow AI** (`Qwen3.5-0.8B-LuminaFlow-FT.gguf`) for transforming messy, unstructured thoughts into clean, structured action plans.

## Source & Attribution

- **Generated With:** [Adaption Labs](https://adaptionlabs.ai) (**Invent a Dataset** / Adaptive Data workflow)
- **File:** [`unstructured_notes_to_json.jsonl`](unstructured_notes_to_json.jsonl)
- **Target Base Model:** `unsloth/Qwen3.5-0.8B` (fine-tuned via LoRA on Google Colab L4 GPU)

## Verified Dataset Profile

| Metric | Value |
|---|---|
| Format | JSON Lines (`.jsonl`, UTF-8) |
| File Size | `192,921` bytes (~188 KB) |
| Total Records | `350` prompt–completion pairs |
| Keys | `enhanced_prompt`, `enhanced_completion` |
| Valid JSON Completions | `350 / 350` (`100%`) |
| Total Extracted Items | `1,060` structured tasks |
| Items with `due` Timestamp/Hint | `395` (e.g., `"tmrw at 10am"`, `"nov 10th"`, `"next monday at 4pm"`) |
| Items with `due: null` | `665` |
| Unique Section Categories | `72` (`Personal`, `Action Items`, `Errands`, `Meetings`, `Academics`, `Work`, `Development`, etc.) |

## Schema & Sample Record

Each line contains an unstructured input note (`enhanced_prompt`) paired with a structured JSON hierarchy (`enhanced_completion`) organized into `sections` (`category` + `items` with `task` and nullable `due`):

```json
{
  "enhanced_prompt": "Structure the following input into JSON:\nDev: did u see the new habit tracker template?\nCasey: yeah looks good but needs tweaks\nDev: lets review it together tmrw at 10am?\nCasey: perfect ill send invite",
  "enhanced_completion": "{\n  \"sections\": [\n    {\n      \"category\": \"Meetings\",\n      \"items\": [\n        {\n          \"task\": \"Review habit tracker template together\",\n          \"due\": \"tmrw at 10am\"\n        }\n      ]\n    },\n    {\n      \"category\": \"Action Items\",\n      \"items\": [\n        {\n          \"task\": \"Send invite\",\n          \"due\": null\n        }\n      ]\n    }\n  ]\n}"
}
```

## Documentation Links

- [Adaption Labs Data Curation Guide](../docs/adaption-labs.md) — How this dataset was generated and why structured curation helps a `0.8B` model.
- [Fine-Tuning Guide (Colab + Unsloth)](../docs/fine-tuning.md) — Exact Python 3 / L4 GPU training notebook and `Q4_K_M` GGUF export instructions.
