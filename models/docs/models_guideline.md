# Models guideline

**A model is data; the module is the code.** Each JSON file here describes one
model. Adding a model never needs Rust or Svelte changes: drop a file here and
it appears on the Models screen. The code that reads these files is
`backend/crates/blue-codex-core/src/models` (see `backend/docs/modules/models.md`).

The files ship inside the installer (`bundle.resources: "../models/*.json"`)
and are read at start-up by `load_configs`. Only `*.json` directly in this
folder are loaded; this `docs/` folder is ignored.

## Fields

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | Stable key (settings, eval runs refer to it). Lowercase, dashes/dots. Never rename. |
| `name` | yes | Shown in the UI |
| `roles` | yes | `"builder"` (builds knowledge in Prepare) and/or `"translator"` |
| `hf_repo` | for download | Hugging Face repo, e.g. `unsloth/Qwen3.8-27B-GGUF` |
| `gguf_file` | for local | File name inside the repo, also looked up in the app models dir and HF cache |
| `n_ctx` | yes | Context size passed as `-c` |
| `n_gpu_layers` | yes | `-ngl`; `-1` = all on GPU |
| `extra_args` | no | More `llama-server` args, e.g. `["--chat-template", "gemma"]` |
| `jinja` | no (true) | `false` → `--no-jinja`. Must be `false` when `extra_args` names a built-in `--chat-template`, or the name is used as the template text |
| `endpoint_url` | no | An OpenAI-compatible server to use instead of a local file |
| `request_extra` | no | JSON merged into every chat request, e.g. `{"chat_template_kwargs": {"enable_thinking": false}}` |

## Current models

| File | Roles | Notes |
|---|---|---|
| `qwen3.8-27b.json` | builder, translator | Default local model; thinking turned off per request |
| `hy-mt3-7b.json` | translator | Translation-tuned candidate |
| `translategemma-12b.json` | translator | Built-in `gemma` template, so `jinja: false` |

## Rules

- Fit the GPU: 16 GB VRAM, one model loaded at a time. Pick a quant that loads
  fully (`n_gpu_layers: -1`) and check it with the Models screen's Load.
- Never commit weights (`*.gguf`) anywhere in the repo.
- Use the `add-model` skill for the full checklist.
