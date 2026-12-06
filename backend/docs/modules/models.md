# Models (backend)

## Overview

Everything about model files and the GPU: loading the model configs, finding
each model's file or server, downloading GGUFs from Hugging Face, and running
`llama-server` (one at a time). The UI is `frontend/src/lib/modules/models`.

## Structure

```
modules/models/
├─ mod.rs        re-exports
├─ config.rs     ModelConfig, Role, load_configs(dir) — reads models/*.json
├─ resolve.rs    resolve(cfg, settings, paths) → ModelLocation {File, Endpoint, Missing};
│                SearchPaths (app models dir + HF caches); normalize_endpoint
├─ download.rs   download(cfg, dir, base_url, progress) — resumable .part, then rename
├─ runner.rs     ModelRunner (ensure / stop / stop_within / current), Spawner trait,
│                SidecarSpawner (llama-server + Windows Job Object), health wait
└─ commands.rs   list_models, set_model_file, set_model_endpoint, download_model,
                 load_model, unload_model, set_translator; event `model-download`
```

## Notes

- **Lookup order** (`resolve`): settings endpoint → settings file (if it
  exists) → config `endpoint_url` → `app_models_dir/<gguf_file>` → HF cache →
  `Missing`.
- **Runner:** `ensure` reuses the running server for the same model, else
  stops it and starts the new one; a `stop` during a load cancels the load.
  Kills run on `spawn_blocking`. A Job Object (KILL_ON_JOB_CLOSE) ends
  `llama-server` if the app dies; on exit `stop_within(3s)` runs first.
- **Server args:** `-m <file> --host 127.0.0.1 --port <free port> -c <n_ctx> -ngl <n_gpu_layers>`, `--jinja` or
  `--no-jinja` from the config's `jinja`, then `extra_args`.
- `load_model` / `unload_model` return "A model test is running." while
  `eval_running` is set.
- Real-GPU checks: `real_qwen_starts`, `real_unicode_path_starts`,
  `print_resolution` (ignored tests in `runner.rs` / `resolve.rs`),
  `real_builtin_gemma_template` in `tests/real_gpu.rs`.
