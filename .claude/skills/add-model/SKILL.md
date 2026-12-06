---
name: add-model
description: Use when adding or changing a Blue Codex model config — a new GGUF from Hugging Face, a new translator candidate, or a model served by an external OpenAI-compatible server.
---

# Add a model

A model is a JSON file in `models/`; no code changes are needed.

1. Read `models/docs/models_guideline.md` (fields and rules).
2. Find the GGUF: the Hugging Face repo and the exact file name. Choose a quant
   that fits 16 GB VRAM fully on GPU (roughly: file size ≤ 13 GB for
   `n_ctx` 8192).
3. Check the chat template. If the GGUF's own Jinja template works, leave
   `jinja` out. If llama.cpp needs a built-in one, set
   `"extra_args": ["--chat-template", "<name>"]` **and** `"jinja": false`.
4. Write `models/<id>.json` with a new, stable `id` (lowercase, dashes/dots).
   For an external server, set `endpoint_url` instead of the file fields.
5. Run `cargo test --manifest-path backend/Cargo.toml models::config` — the
   config tests load every file in `models/`.
6. Add the model to the "Current models" table in the guideline.
7. Ask Hieu before downloading big files, then check in the app
   (`npm run dev` → Settings → Models): Download, Load, and for a translator,
   run the Model test.

Never commit `*.gguf` files.
