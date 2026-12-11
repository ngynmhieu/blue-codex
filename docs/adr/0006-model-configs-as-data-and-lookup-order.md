# ADR-0006: Model configs are data; files are found, never bundled

- **Status:** Superseded by ADR-0020 (no translation model in the app; removed 2026-12-11)
- **Date:** 2026-12-06
- **Deciders:** Hieu (lookup order), Claude (config format)

## Context

GGUF files are several GB. Hieu already keeps Qwen3.8-27B in the Hugging
Face cache. Scanning the whole disk is slow and surprising.

## Decision

- Each model is a JSON file in `models/` (id, roles, HF repo and file,
  `n_ctx`, `n_gpu_layers`, `extra_args`, `jinja`, `endpoint_url`,
  `request_extra`), bundled with the installer. See
  `models/docs/models_guideline.md`.
- A model's location is resolved in this order: endpoint saved in settings →
  file saved in settings (if it exists) → the config's `endpoint_url` → the
  app's models folder → the Hugging Face cache → **Missing**. From Missing,
  the user can pick a file or download it once from Hugging Face (resumable).
- Weights are never committed or bundled.
- `jinja: false` (→ `--no-jinja`) is required when a config names a
  llama.cpp built-in template with `--chat-template`; otherwise llama-server
  compiles the name itself as the template.

## Alternatives considered

- **Bundle a default model** — the installer would be 15+ GB.
- **Scan disks for `.gguf`** — slow, and finds files the user did not mean.

## Consequences

- Adding a model is a JSON file; the Models screen shows where each model is.
- Model ids are stable keys (settings and eval runs use them): never rename.
