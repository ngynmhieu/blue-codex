# Backend guidelines

The Rust side of Blue Codex. It owns the files: it reads each game's
Brief, does the OCR and matching for Play, and looks up text outside the script. Later it also writes the
translation store and runs the agent server (ADR-0020 to ADR-0023). There is no
model and no GPU work in the backend: `lookup` asks Ollama, a separate program
(ADR-0044). The frontend reaches it
only through Tauri commands and events (see `docs/architecture.md`,
"Commands and events").

## Two crates in one workspace

`backend/` is a **Cargo workspace**: one `Cargo.toml` at the top that groups
two crates (Rust packages), built together, sharing one `Cargo.lock` and one
`target/` folder (ADR-0018).

| Crate | Kind | What it is | Depends on |
|---|---|---|---|
| `blue-codex-core` | library | **All the logic**: the games library and their Briefs, reading the picture (`ocr`), Play's reader (`play`) and text outside the script (`lookup`). Plain Rust. | serde, serde_json, windows (OCR)… **never Tauri** |
| `blue-codex-app` | binary (+ lib) | **The desktop app**: opens the window, holds `AppState`, defines the Tauri commands and events. A thin layer. | `blue-codex-core`, `tauri` |

```mermaid
flowchart LR
  ui["frontend<br/>(Svelte, in the window)"]
  subgraph ws["backend/ — Cargo workspace"]
    direction LR
    subgraph app["crate: blue-codex-app (bin)"]
      lib["lib.rs<br/>run(): window, setup, register commands"]
      state["state.rs<br/>AppState, AppPaths"]
      cmds["commands/<br/>library.rs, lookup.rs, play.rs, update.rs"]
    end
    subgraph core["crate: blue-codex-core (lib) — no Tauri"]
      library["library"]
      play["play"]
      ocr["ocr"]
      lookup["lookup"]
      play --> ocr
      play -- "checks words.json" --> lookup
      lookup --> ocr
      lookup -- "Term" --> library
    end
  end
  ui -- "invoke / listen" --> cmds
  lib --> state
  lib --> cmds
  cmds --> state
  cmds --> library & play & lookup
  state --> library & play & lookup
```

**Why two crates:** the rule "logic never touches Tauri" is enforced by the
compiler. `blue-codex-core` does not list `tauri` as a dependency, so any
Tauri type used there fails to build. The core also compiles and tests
without the Tauri stack, and a change in the app layer does not recompile the
core.

**How they connect:** the app's `Cargo.toml` lists
`blue-codex-core = { workspace = true }` (a path dependency), so its code can
write `use blue_codex_core::library::GameLibrary;`. The core only exposes what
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
   │  └─ src/
   │     ├─ lib.rs               declares the modules: library, lookup, ocr, play
   │     ├─ library/             GameLibrary: the games folder, each game's Brief (read-only) and its cover (`cover.rs`, written by the app)
   │     ├─ lookup/              an area of the picture → the Vietnamese of its words, through a small model
   │     ├─ ocr/                 the words in a picture, with Windows OCR
   │     └─ play/                the English of dialogue and narration → its Vietnamese (`Session` is what the commands use)
   └─ blue-codex-app/            binary — the Tauri app
      ├─ Cargo.toml  build.rs    tauri-build runs at compile time
      ├─ tauri.conf.json         window and installer settings (dragDropEnabled: false, so file drops reach the page;
      │                          decorations: false and min 960 × 600, the app draws its own title bar, ADR-0025)
      ├─ capabilities/ icons/    Tauri permissions (default.json: core:default, dialog:allow-open, the window
      │                          buttons' core:window:* ones), app icons
      └─ src/
         ├─ main.rs              calls lib::run()
         ├─ lib.rs               run(): setup (AppState), generate_handler!
         ├─ state.rs             AppState (shared by all commands), AppPaths, app_paths()
         └─ commands/            one file per feature: #[tauri::command] fns + event payloads
            ├─ library.rs
            ├─ lookup.rs         an area of the picture in, its Vietnamese out; whether the model is ready
            ├─ play.rs           a picture in, what to show out
            └─ update.rs         a newer version of the app: find it, install it
         (and src/setup/main.rs, the setup program, built only with the feature `setup`)
```

A feature has one folder in the core (`src/<feature>/`) and, if the UI needs
it, one file in the app (`src/commands/<feature>.rs`). The frontend module of
the same name (`frontend/src/lib/modules/<feature>`) calls those commands.
One exception: `lookup` has no frontend module of its own, its UI is `Lens.svelte` in `modules/play`.

## Rules

1. **Logic goes in `blue-codex-core`.** If it can be written without Tauri,
   it belongs in the core, with unit tests beside it. The app crate only
   wires: read `State<AppState>`, call the core, map errors to `String`, emit
   events.
2. **Never add `tauri` to the core's `Cargo.toml`.** If core code needs to
   report progress, take a callback (such as `impl Fn(done, total)`) and let
   the command turn it into an event.
3. **Commands return `Result<T, String>`** with a sentence the UI shows as
   is. Payloads are `Serialize` structs with snake_case fields; the matching
   TypeScript types live in `frontend/src/lib/modules/<feature>/api.ts`.
   Payloads the UI shares with core logic (like `Brief`) are defined in the
   core.
4. **New command checklist:** the function in
   `blue-codex-app/src/commands/<feature>.rs`, its line in
   `generate_handler![…]` in `blue-codex-app/src/lib.rs`, the wrapper and types
   in the frontend `api.ts`, and the commands table in `docs/architecture.md`.
5. **Core module dependencies go one way.** Today there are
   `library`, `lookup`, `ocr` and `play`. `ocr` and `library` are on their own; `lookup` uses
   `ocr` and the Brief's terms from `library`; `play` uses `ocr`, and `lookup` only to check
   the word list of an update. `lookup` never uses `play`. Phase 2 modules may depend on
   `library`, never the reverse. Inside the
   core, paths are `crate::<module>`; in the app, `blue_codex_core::<module>`.
6. **Dependency versions live in the workspace `Cargo.toml`**
   (`[workspace.dependencies]`); crates opt in with `name.workspace = true`.
7. **Files:** app data goes under the app data dir
   (`%APPDATA%\dev.hieu.bluecodex\`), never the repo. Writes must never leave
   a half-written file: write to a temp file and rename it over the old one.
   Only the app process writes game data; processes started by Claude see a
   private copy of `%APPDATA%` (ADR-0021).
8. **Tests:** unit tests in each file (`#[cfg(test)]`), building their own
   files in a temp dir. Anything that needs personal data is `#[ignore]`.

## Commands

```
cargo test   --manifest-path backend/Cargo.toml --workspace          # all unit tests
cargo test   --manifest-path backend/Cargo.toml -p blue-codex-core   # just the core
cargo clippy --manifest-path backend/Cargo.toml --workspace --all-targets
cargo tree   --manifest-path backend/Cargo.toml -p blue-codex-core | findstr tauri   # must print nothing
```
