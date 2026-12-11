# Backend guidelines

The Rust side of Blue Codex. It owns the GPU (one `llama-server` at a time),
files, settings and every LLM call. The frontend reaches it only through
Tauri commands and events (see `docs/architecture.md`, "Commands and events").

## Two crates in one workspace

`backend/` is a **Cargo workspace**: one `Cargo.toml` at the top that groups
two crates (Rust packages), built together, sharing one `Cargo.lock` and one
`target/` folder (ADR-0018).

| Crate | Kind | What it is | Depends on |
|---|---|---|---|
| `blue-codex-core` | library | **All the logic**: models and the GPU runner, the LLM client and translation, the translator test, settings, the games library. Plain Rust. | serde, tokio, reqwest… **never Tauri** |
| `blue-codex-app` | binary (+ lib) | **The desktop app**: opens the window, holds `AppState`, defines the Tauri commands and events, bundles `llama-server`. A thin layer. | `blue-codex-core`, `tauri` |

```mermaid
flowchart LR
  ui["frontend<br/>(Svelte, in the window)"]
  subgraph ws["backend/ — Cargo workspace"]
    direction LR
    subgraph app["crate: blue-codex-app (bin)"]
      lib["lib.rs<br/>run(): window, setup, register commands, exit hook"]
      state["state.rs<br/>AppState, AppPaths"]
      cmds["commands/<br/>models.rs · eval.rs · library.rs"]
    end
    subgraph core["crate: blue-codex-core (lib) — no Tauri"]
      models["models"]
      llm["llm"]
      eval["eval"]
      settings["settings"]
      library["library"]
      util["util"]
    end
  end
  ui -- "invoke / listen" --> cmds
  lib --> state
  lib --> cmds
  cmds --> state
  cmds --> models
  cmds --> eval
  cmds --> library
  state --> models
  state --> eval
  state --> settings
  eval --> llm
  eval --> models
  models --> settings
```

**Why two crates:** the rule "logic never touches Tauri" is enforced by the
compiler. `blue-codex-core` does not list `tauri` as a dependency, so any
Tauri type used there fails to build. The core also compiles and tests
without the Tauri stack, and a change in the app layer does not recompile the
core.

**How they connect:** the app's `Cargo.toml` lists
`blue-codex-core = { workspace = true }` (a path dependency), so its code can
write `use blue_codex_core::models::ModelRunner;`. The core only exposes what
it marks `pub`; its `lib.rs` is the public API, like a frontend module's
`index.ts`.

## Layout

```
backend/
├─ Cargo.toml                    workspace: members, shared dependency versions, release profile
├─ Cargo.lock  target/           shared by both crates (target/ is gitignored)
├─ docs/                         this file + modules/<feature>.md
└─ crates/
   ├─ blue-codex-core/           library — the logic
   │  ├─ Cargo.toml
   │  ├─ src/
   │  │  ├─ lib.rs               declares the modules: models, llm, eval, settings, library, util
   │  │  ├─ models/              config, resolve, download (+ Downloads guard), runner, status
   │  │  ├─ llm/                 LlmProvider, openai client, translate
   │  │  ├─ eval/                fixture, run, score, EvalStore (mod.rs)
   │  │  ├─ settings/            Settings load/save
   │  │  ├─ library/             GameLibrary: the games folder, each game's Brief (read-only)
   │  │  └─ util/                fs::write_atomic, throttle::Throttle
   │  └─ tests/real_gpu.rs       #[ignore] checks with the real GPU and models
   └─ blue-codex-app/            binary — the Tauri app
      ├─ Cargo.toml  build.rs    tauri-build runs at compile time
      ├─ tauri.conf.json         window, bundle (sidecar, DLLs, ../../../models/*.json)
      ├─ capabilities/ icons/    Tauri permissions, app icons
      ├─ binaries/               llama-server + DLLs (fetched by script, gitignored)
      └─ src/
         ├─ main.rs              calls lib::run()
         ├─ lib.rs               run(): plugins, setup (AppState), generate_handler!, exit hook
         ├─ state.rs             AppState (shared by all commands), AppPaths, app_paths()
         └─ commands/            one file per feature: #[tauri::command] fns + event payloads
            ├─ models.rs
            ├─ eval.rs
            └─ library.rs
```

A feature has one folder in the core (`src/<feature>/`) and, if the UI needs
it, one file in the app (`src/commands/<feature>.rs`). The frontend module of
the same name (`frontend/src/lib/modules/<feature>`) calls those commands.

## Rules

1. **Logic goes in `blue-codex-core`.** If it can be written without Tauri,
   it belongs in the core, with unit tests beside it. The app crate only
   wires: read `State<AppState>`, call the core, map errors to `String`, emit
   events.
2. **Never add `tauri` to the core's `Cargo.toml`.** If core code needs to
   report progress, take a callback (`impl Fn(u64, Option<u64>)`, as
   `download` does) and let the command turn it into an event.
3. **Commands return `Result<T, String>`** with a sentence the UI shows as
   is. Payloads are `Serialize` structs with snake_case fields; the matching
   TypeScript types live in `frontend/src/lib/modules/<feature>/api.ts`.
   Payloads the UI shares with core logic (like `ModelStatus`) are defined in
   the core.
4. **New command checklist:** the function in
   `blue-codex-app/src/commands/<feature>.rs`, its line in
   `generate_handler![…]` in `blue-codex-app/src/lib.rs`, the wrapper and types
   in the frontend `api.ts`, and the commands table in `docs/architecture.md`.
5. **Core module dependencies go one way:** `eval → llm, models`,
   `models → settings`; `llm` depends on no other module; `util` on none.
   Inside the core, paths are `crate::<module>`; in the app,
   `blue_codex_core::<module>`.
6. **Dependency versions live in the workspace `Cargo.toml`**
   (`[workspace.dependencies]`); crates opt in with `name.workspace = true`.
7. **The GPU has one owner.** Only `ModelRunner` starts or stops
   `llama-server`. Anything that needs a model goes through `runner.ensure`,
   and work that must not be interrupted (the model test) sets
   `eval_running` so load/unload are refused meanwhile.
8. **Files:** write with `util::fs::write_atomic`. App data goes under the
   app data dir (`%APPDATA%\dev.hieu.bluecodex\`), never the repo.
9. **Tests:** unit tests in each file (`#[cfg(test)]`); fakes for the
   spawner and LLM. Anything that needs the GPU, a model file or personal
   data is `#[ignore]` (in `blue-codex-core/tests/real_gpu.rs` or beside the
   code).

## Commands

```
cargo test   --manifest-path backend/Cargo.toml --workspace          # all unit tests
cargo test   --manifest-path backend/Cargo.toml -p blue-codex-core   # just the core
cargo test   --manifest-path backend/Cargo.toml --test real_gpu <name> -- --ignored --nocapture
cargo clippy --manifest-path backend/Cargo.toml --workspace --all-targets
cargo tree   --manifest-path backend/Cargo.toml -p blue-codex-core | findstr tauri   # must print nothing
```
