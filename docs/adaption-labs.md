# Dataset Engineering with Adaption Labs

> [← Back to README](../README.md) · [Fine-Tuning Guide](fine-tuning.md) · [Dataset Card](../datasets/README.md)

LuminaFlow's on-device intelligence starts with **data quality, not brute-force parameter count**. Because the bundled assistant is an ultra-lightweight **0.8B parameter model** (`Qwen3.5-0.8B`), teaching it to reliably decompose messy human notes requires clean, schema-consistent supervision.

We structured and generated the fine-tuning dataset using **[Adaption Labs](https://adaptionlabs.ai)** — specifically its **Invent a Dataset** and **Adaptive Data** workflows — and included the full corpus directly in [`datasets/unstructured_notes_to_json.jsonl`](../datasets/unstructured_notes_to_json.jsonl).

---

## 1. What is Adaption Labs?

**[Adaption Labs](https://adaptionlabs.ai)** is a data-centric AI platform focused on automated data optimization and behavior-driven dataset synthesis:

- **Invent a Dataset:** Instead of manually scraping and hand-labeling thousands of documents, you describe the exact target behavior (e.g., *"convert messy, informal notes, chat threads, and brain dumps into structured JSON sections with categorized tasks and extracted deadlines"*), and the platform synthesizes structured, schema-aligned training rows.
- **Adaptive Data / Forge:** Transforms raw, unstructured inputs into consistent JSONL prompt–completion pairs (`enhanced_prompt` and `enhanced_completion`) with clean structural boundaries, domain diversity, and formatting consistency.

---

## 2. How Adaption Labs Was Used in LuminaFlow

<div align="center">
  <img src="assets/ai-pipeline.svg" alt="Adaption Labs to Colab L4 to LuminaFlow GGUF Pipeline" width="100%" />
</div>

### Step-by-Step Curation Workflow
1. **Behavioral Definition:** Defined the core LuminaFlow structuring behavior — take chaotic real-world inputs (multi-person chat snippets, stream-of-consciousness brain dumps, study reminders, work/errand mixes) and decompose them into grouped sections and atomic tasks without dropping deadlines or fabricating extra facts.
2. **Dataset Generation (`Invent a Dataset`):** Used Adaption Labs to generate and enhance diverse input–output pairs covering everyday personal, engineering, academic, meeting, and errand scenarios.
3. **JSONL Export (`enhanced_prompt` / `enhanced_completion`):** Exported the curated corpus as UTF-8 JSON Lines into `unstructured_notes_to_json.jsonl`, ready for direct consumption in our Google Colab Unsloth script (whose `IN_KEYS` and `OUT_KEYS` explicitly include `"enhanced_prompt"` and `"enhanced_completion"`).

---

## 3. Verified Corpus Breakdown (`datasets/unstructured_notes_to_json.jsonl`)

Every metric below is verified directly against [`datasets/unstructured_notes_to_json.jsonl`](../datasets/unstructured_notes_to_json.jsonl):

| Metric | Verified Value |
|---|---|
| **File Size** | `192,921` bytes (`~188 KB`) |
| **Total Training Rows** | `350` JSONL records |
| **JSONL Keys** | `enhanced_prompt`, `enhanced_completion` |
| **Schema Validity** | `350 / 350` (`100%`) parse cleanly as valid JSON completions |
| **Total Action Items** | `1,060` individual `{ "task", "due" }` entries |
| **Items with Deadlines** | `395` items with explicit or relative `due` phrases (`"tmrw at 10am"`, `"nov 10th"`, `"next monday at 4pm"`, `"tonight"`, `"asap"`) |
| **Items without Deadlines** | `665` items with `"due": null` (preventing date hallucination) |
| **Unique Section Categories** | `72` distinct categories |

### Top Categories in the Corpus
`Personal` (`110`) · `Action Items` (`107`) · `Errands` (`90`) · `Meetings` (`83`) · `Academics` (`30`) · `Work` (`23`) · `Development` (`20`) · `Events` (`12`) · `Ideas` (`7`) · plus `63` specialized domain categories (`Career`, `Research`, `Finance`, `Health`, `Pediatric Yoga`, `Workshops`, etc.).

### Representative Examples

**Example 1 — Chat Transcript → Meetings + Action Items**
- **Input (`enhanced_prompt`):**
  ```text
  Structure the following input into JSON:
  Dev: did u see the new habit tracker template?
  Casey: yeah looks good but needs tweaks
  Dev: lets review it together tmrw at 10am?
  Casey: perfect ill send invite
  ```
- **Target (`enhanced_completion`):**
  ```json
  {
    "sections": [
      {
        "category": "Meetings",
        "items": [
          { "task": "Review habit tracker template together", "due": "tmrw at 10am" }
        ]
      },
      {
        "category": "Action Items",
        "items": [
          { "task": "Send invite", "due": null }
        ]
      }
    ]
  }
  ```

**Example 2 — Comma-Separated Brain Dump → Categorized Sections**
- **Input (`enhanced_prompt`):**
  ```text
  Structure the following input into JSON:
  brain dump: organize the home office, buy a new ergonomic chair, research time blocking techniques for better focus, clean out the junk drawer, update the resume
  ```
- **Target (`enhanced_completion`):**
  ```json
  {
    "sections": [
      {
        "category": "Home Office",
        "items": [
          { "task": "Organize the home office", "due": null },
          { "task": "Buy a new ergonomic chair", "due": null },
          { "task": "Clean out the junk drawer", "due": null }
        ]
      },
      {
        "category": "Productivity",
        "items": [
          { "task": "Research time blocking techniques for better focus", "due": null }
        ]
      },
      {
        "category": "Career",
        "items": [
          { "task": "Update the resume", "due": null }
        ]
      }
    ]
  }
  ```

---

## 4. Why Adaption Labs Matters for LuminaFlow

1. **Precision for Sub-1B Models:** An `0.8B` model running locally on a laptop GPU (`~522 MB` quantized) cannot rely on huge parameter memory to absorb noisy training data. Adaption Labs' uniform JSONL structure gives LoRA gradients a clean, unambiguous signal.
2. **Explicit `due: null` Discipline:** Having `665` explicit `"due": null` examples alongside `395` real deadline examples teaches the model **not to invent due dates** when none exist in the user's raw note.
3. **Bridging Training & Runtime Mechanisms:**
   - **During Fine-Tuning:** `unstructured_notes_to_json.jsonl` teaches `Qwen3.5-0.8B` structural decomposition, topic clustering, and faithful preservation of entities and times.
   - **At App Runtime:** LuminaFlow's prompt layer (`src-tauri/src/ai/prompts.rs`) pairs the fine-tuned `Qwen3.5-0.8B-LuminaFlow-FT.gguf` weights with 4 Markdown structuring templates (`Clean Outline`, `Meeting Notes`, `Study Notes`, `Action Checklist`), `enable_thinking: false`, and `guard_structured_output()` verification before rendering into TipTap blocks (`markdownToTipTap.ts`).

---

## 5. How Contributors Can Extend the Dataset

If you want to contribute new training splits for LuminaFlow (such as dedicated **Study Notes**, **Meeting Minutes**, or **`[[ACTION:CREATE_TODO|...]]` Tool Calling** datasets):
1. Use **Adaption Labs** (*Invent a Dataset* or *Adaptive Data*) to synthesize `prompt`/`completion` or `enhanced_prompt`/`enhanced_completion` JSONL rows matching your target workspace behavior.
2. Place new or expanded `.jsonl` files in `datasets/` and verify `100%` JSON parseability.
3. Retrain using the [Colab L4 Fine-Tuning Guide](fine-tuning.md) and benchmark against the built-in `guard_structured_output` checks.
