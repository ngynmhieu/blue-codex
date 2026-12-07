# Models (backend)

## Overview

Everything about model files and the GPU: loading the model configs, finding
each model's file or server, downloading GGUFs from Hugging Face, and running
`llama-server` (one at a time). The UI is `frontend/src/lib/modules/models`.

## Structure

```
blue-codex-core/src/models/          (logic, no Tauri)
├─ mod.rs        re-exports: the module's public API
├─ config.rs     ModelConfig, Role, load_configs(dir) — reads models/*.json
├─ resolve.rs    resolve(cfg, settings, paths) → ModelLocation {File, Endpoint, Missing};
│                SearchPaths (app models dir + HF caches); normalize_endpoint
├─ download.rs   download(cfg, dir, base_url, progress) — resumable .part, then rename;
│                Downloads / DownloadGuard — at most one download per model
├─ runner.rs     ModelRunner (ensure / stop / stop_within / current), Spawner trait,
│                SidecarSpawner (llama-server + Windows Job Object), health wait
└─ status.rs     ModelStatus, LocationKind, model_statuses — what the Models screen shows

blue-codex-app/src/commands/models.rs (Tauri layer)
                 list_models, set_model_file, set_model_endpoint, download_model,
                 load_model, unload_model, set_translator; event `model-download`
                 (DownloadProgress, throttled with util::throttle)
```

## Loading a model

```mermaid
flowchart TD
  cmd["load_model(id)<br/>app: commands/models.rs"] --> busy{"eval_running?"}
  busy -- yes --> refuse["Err: A model test is running."]
  busy -- no --> res["resolve(cfg, settings, paths)<br/>core: models/resolve.rs"]
  res --> loc{"ModelLocation"}
  loc -- Endpoint --> ep["stop any local server, use that URL<br/>(no process started)"]
  loc -- Missing --> miss["Err: model has no local file or endpoint"]
  loc -- File --> same{"same model already running?"}
  same -- yes --> reuse["reuse the running server"]
  same -- no --> stop["stop the current llama-server"]
  stop --> spawn["spawn llama-server on 127.0.0.1:free port<br/>(in the Job Object)"]
  spawn --> health{"GET /health ok<br/>within 180 s?"}
  health -- yes --> ready["Endpoint ready for llm"]
  health -- no / stop requested --> fail["kill it, return the error"]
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
