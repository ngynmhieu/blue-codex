# Backend guidelines

The Rust side of Blue Codex: a Tauri 2 app (crate `blue-codex-app`, library
`blue_codex_app_lib`). It owns the GPU (one `llama-server` at a time), files,
settings and every LLM call. The frontend reaches it only through Tauri
commands and events.

## Layout

```
backend/
├─ docs/                     this file + modules/<feature>.md
├─ src/
│  ├─ main.rs                calls lib::run()
│  ├─ lib.rs                 declares app, modules, shared
│  ├─ app/                   the shell: Tauri builder, command registration, exit hook
│  │  ├─ mod.rs              run(): plugins, setup (AppState), invoke_handler, GPU-free on exit
│  │  └─ state.rs            AppState (shared by all commands), AppPaths, Downloads guard
│  ├─ shared/                business-agnostic helpers
│  │  ├─ fs.rs               write_atomic
│  │  └─ throttle.rs         Throttle (rate-limits progress events)
│  └─ modules/<feature>/     one vertical slice per feature
│     ├─ mod.rs              module doc + public re-exports
│     ├─ <logic>.rs          plain Rust, unit-tested, no Tauri types
│     └─ commands.rs         #[tauri::command] fns + event payloads for the UI
├─ tests/real_gpu.rs         #[ignore] checks against a real GPU and real models
├─ binaries/                 llama-server + DLLs (fetched, gitignored)
├─ capabilities/ icons/      Tauri permissions and app icons
├─ tauri.conf.json           build, bundle (sidecar, DLLs, ../models/*.json)
└─ Cargo.toml
```

## Rules

1. **Feature code lives in `modules/<feature>/`.** `app/` only wires things
   together; `shared/` holds helpers that know nothing about features.
2. **Logic stays free of Tauri.** Put the work in plain functions and types
   (`resolve`, `run_models`, `summarize`…) and test them directly.
   `commands.rs` is a thin layer: read `State<AppState>`, call the logic, map
   errors to `String`, emit events.
3. **Commands return `Result<T, String>`** with a sentence the UI can show as
   is. Payloads are `Serialize` structs with snake_case fields; the matching
   TypeScript types live in `frontend/src/lib/modules/<feature>/api.ts`.
4. **New command checklist:** write it in `modules/<feature>/commands.rs`,
   register it in `app/mod.rs` (`generate_handler!`), add its wrapper and
   types to the frontend `api.ts`, and update both module docs.
5. **Dependencies between modules** go one way: `eval → llm, models`,
   `models → settings`, `llm` depends on no other module. Paths use
   `crate::modules::<x>`, `crate::app::state`, `crate::shared::<x>`.
6. **The GPU has one owner.** Only `ModelRunner` starts or stops
   `llama-server`. Anything that needs a model goes through `runner.ensure`,
   and work that must not be interrupted (the model test) sets
   `eval_running` so load/unload are refused meanwhile.
7. **Files:** write with `shared::fs::write_atomic`. App data goes under the
   app data dir (`%APPDATA%\dev.hieu.bluecodex\`), never the repo.
8. **Tests:** unit tests in each file (`#[cfg(test)]`); fakes for the
   spawner and LLM. Anything that needs the GPU, a model file or personal
   data is `#[ignore]` (in `tests/real_gpu.rs` or beside the code).

## Commands

```
cargo test --manifest-path backend/Cargo.toml                      # unit tests
cargo test --manifest-path backend/Cargo.toml --test real_gpu <name> -- --ignored --nocapture
cargo clippy --manifest-path backend/Cargo.toml --all-targets
```
