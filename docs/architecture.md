# Blue Codex — Architecture

How the app is put together, at three zoom levels (C4 style): the system in
its world, the processes it runs, and the components inside each. Why it is
built this way is recorded in the [decision records](adr/README.md).

Status markers: **built** = in the code today; **planned** = decided, not
built yet (Prepare and Play, Plans 2 and 3).

## 1. Context

Blue Codex is a personal Windows desktop app. It translates English game
dialogue into Vietnamese using knowledge of the story it builds from one
document per game. Everything runs on the user's PC and home network.

```mermaid
flowchart LR
  user([Player at the PC])
  phone([Player's phone<br/>same Wi-Fi])
  app[Blue Codex<br/>desktop app]
  hf[(Hugging Face<br/>model downloads)]
  ext[OpenAI-compatible server<br/>optional, by URL]
  gpu[[GPU · 16 GB VRAM]]

  user -- screens --> app
  phone -- photo of the TV, LAN only --> app
  app -- one-time GGUF download --> hf
  app -. optional .-> ext
  app -- runs one model --> gpu
```

- **Inputs:** a game document (Prepare) and phone photos of the TV (Play).
- **Outside services:** Hugging Face only to download model files. A cloud or
  remote model is possible by URL but off by default (ADR-0004).
- **Never leaves the PC:** scripts, knowledge, translations, photos
  (ADR-0009).

## 2. Containers (processes and stores)

**The backend is the app.** There is no separate backend server running
beside the UI. Windows starts `blue-codex-app.exe`, which is the compiled
Rust backend. Its Rust code runs first: it builds the shared state, then asks
Tauri to open a window. Everything else hangs off that one process:

- **The window is a webview owned by the app.** Tauri uses WebView2 (the Edge
  engine without the browser around it). The engine runs in
  `msedgewebview2.exe` helper processes, but they belong to the app and close
  with it.
- **The frontend is files, not a server.** The built SvelteKit files
  (`frontend/build`) are packed into the `.exe` at build time, and the
  webview loads them from there: no web server and no port. Only in
  `npm run dev` does the webview load them from Vite on `localhost:1420`,
  for hot reload.
- **UI and Rust talk through Tauri's built-in message channel** (IPC), not
  HTTP: commands go UI → Rust and get a reply; events go Rust → UI
  (section 3, "Commands and events").
- **`llama-server` is a child process** the backend starts and stops; it only
  exists while a model is loaded (ADR-0005).
- **The phone** (planned) is the one outside client: it reaches an Axum HTTP
  server that will run inside the same app process, on the LAN only
  (ADR-0013).

```mermaid
flowchart TB
  subgraph app["blue-codex-app.exe — the Rust backend (one process)"]
    direction TB
    be["backend: crate blue-codex-app (Tauri layer)<br/>over crate blue-codex-core (all logic)<br/>Tauri 2 · tokio"]
    axum["Axum LAN server<br/>planned"]
    subgraph win["Window: WebView2 (msedgewebview2.exe helpers, owned by the app)"]
      ui["frontend/build<br/>SvelteKit SPA · Svelte 5<br/>embedded in the .exe"]
    end
    be -- "opens and owns" --> win
    ui -- "commands (invoke): request → reply" --> be
    be -- "events (emit): progress, done" --> ui
    axum --> be
  end

  llama["llama-server.exe<br/>child process · llama.cpp · CUDA<br/>one model on the GPU"]
  phone(["Phone browser<br/>planned"])
  data[("App data dir<br/>%APPDATA%/dev.hieu.bluecodex")]
  cfg[("models/*.json<br/>bundled configs")]

  be -- "starts / stops; HTTP /v1/chat on 127.0.0.1" --> llama
  phone -- "photo upload · LAN + pairing token" --> axum
  be -- "read / write" --> data
  cfg -- "read at start-up" --> be
```

| Container | Tech | Status | Notes |
|---|---|---|---|
| Frontend | SvelteKit (adapter-static SPA), Svelte 5, TypeScript, Vite | built | Runs in the Tauri webview; no server of its own (ADR-0002, ADR-0011) |
| Backend | Rust, Tauri 2, tokio, reqwest, serde | built | Owns the GPU, files, settings and every LLM call |
| `llama-server` | llama.cpp b13026, CUDA 13.5 | built | Bundled sidecar; one process, one model at a time (ADR-0005) |
| External model server | any OpenAI-compatible API | built | Used instead of a local file when a URL is set (ADR-0006) |
| Phone page + LAN server | Svelte build served by Axum, pairing token | planned | Phase 1 input adapter (ADR-0013) |
| App data | JSON / JSONL files; SQLite planned | built (partly) | Settings, downloaded models, eval fixture and runs; games later (ADR-0016) |
| Model configs | `models/*.json` | built | Data, bundled with the installer |

## 3. Components

Both sides are split into the same feature modules (ADR-0010). A feature
called `x` has its logic in `backend/crates/blue-codex-core/src/x`, its Tauri
commands in `backend/crates/blue-codex-app/src/commands/x.rs`, and its UI in
`frontend/src/lib/modules/x`. UI and backend talk only through those
commands and their events (ADR-0011).

### Backend (`backend/`, a Cargo workspace of two crates)

The backend is two Rust crates built together (ADR-0018). The compiler
enforces the split: the core crate has no Tauri dependency at all.

```mermaid
flowchart LR
  subgraph app["blue-codex-app — Tauri layer (the .exe)"]
    lib["lib.rs: run()"]
    state["state.rs: AppState"]
    cm["commands/models.rs"]
    ce["commands/eval.rs"]
    cl["commands/library.rs"]
  end
  subgraph core["blue-codex-core — all logic, no Tauri"]
    models
    llm
    eval
    settings
    library
    util
  end
  lib --> state & cm & ce & cl
  cm --> models
  ce --> eval
  cl --> library
  state --> models & eval & settings & library
  eval --> llm & models
  models --> settings
```

| Component | Crate | Status | Responsibility | Doc |
|---|---|---|---|---|
| `lib.rs`, `state.rs` | app | built | Tauri builder, window, `AppState`, `AppPaths`, command registration, stop the GPU on exit | [backend_guidelines](../backend/docs/backend_guidelines.md) |
| `commands/models.rs`, `commands/eval.rs`, `commands/library.rs` | app | built | The Tauri commands and events for each feature (thin) | [models](../backend/docs/modules/models.md), [eval](../backend/docs/modules/eval.md), [library](../backend/docs/modules/library.md) |
| `models` | core | built | Model configs, file lookup, HF download, `ModelRunner` (+ Job Object), model status | [models](../backend/docs/modules/models.md) |
| `llm` | core | built | `LlmProvider` trait, OpenAI-compatible client, translation prompt with context layers | [llm](../backend/docs/modules/llm.md) |
| `eval` | core | built | Blind translator test: fixture, runs, blind order, ratings, summary | [eval](../backend/docs/modules/eval.md) |
| `settings` | core | built | `settings.json`: model files, endpoints, chosen translator | [settings](../backend/docs/modules/settings.md) |
| `util` | core | built | `write_atomic`, `Throttle` | — |
| `prepare` | core + app | planned | Ingest → structure → knowledge → pre-translate (ADR-0014) | — |
| `play` | core + app | planned | Photo → preprocess → OCR → fuzzy match → gloss or live translate; LAN server | — |
| `library` | core + app | built (read-only) | The games folder and each game's Brief: list games, read one Brief (ADR-0016, ADR-0019). Documents and writing come later | [library](../backend/docs/modules/library.md) |

Module dependencies go one way: `eval → llm, models`; `models → settings`;
`llm` and `library` depend on no other module; `util` on none. The app crate depends on
the core; the core never depends on the app.

### Frontend (`frontend/src/`)

| Component | Status | Responsibility | Doc |
|---|---|---|---|
| `routes/` | built | URLs only; each page mounts one module page | [frontend_guidelines](../frontend/docs/frontend_guidelines.md) |
| `lib/app/` | built | Shell: Nav and layout | — |
| `lib/shared/` | built | `invoke`/`listen`, `errorText`, design tokens and `bc-*` classes | [styling](../frontend/docs/styling_guidelines.md), [dithering](../frontend/docs/dithering_guidelines.md) |
| `lib/modules/models` | built | Models settings screen (`/settings/models`) | [models](../frontend/docs/modules/models.md) |
| `lib/modules/eval` | built | Model test: run, judge blind, results (`/eval`) | [eval](../frontend/docs/modules/eval.md) |
| `lib/modules/library` | built (read-only) | Library (`/`): game cards; Brief (`/games/<id>`): Cast, Glossary, Story with search | [library](../frontend/docs/modules/library.md) |
| `lib/modules/prepare`, `play` | placeholder | Screens S2–S5 from the design canvas | [library](../frontend/docs/modules/library.md) |

### Commands and events (the contract between the two sides)

The UI never touches files, the GPU or a model directly. It does everything
through two kinds of message over Tauri's IPC channel (ADR-0011):

| | Command | Event |
|---|---|---|
| Direction | UI → Rust, with one reply | Rust → UI, no reply |
| UI side | `await invoke('name', args)` | `listen('name', handler)` |
| Rust side | a `#[tauri::command]` fn | `app.emit("name", payload)` |
| Used for | actions and queries: list, load, save, start | progress, "finished", status changes |

**A command is a Rust function the UI calls like an async function.** Each
command takes three pieces:

1. **The Rust function**, in `backend/crates/blue-codex-app/src/commands/<feature>.rs`. It
   reads the shared `AppState`, calls the logic in `blue-codex-core`, and returns
   `Result<T, String>`.
2. **Its registration**, one line in `generate_handler![…]` in
   `backend/crates/blue-codex-app/src/lib.rs`. An unregistered command does not exist for the
   UI.
3. **A typed wrapper** in `frontend/src/lib/modules/<feature>/api.ts`, such as
   `setTranslator(id)`, which calls `invoke('set_translator', { id })`.
   Components only call the wrapper.

Arguments and results cross as JSON. `Ok(value)` resolves the promise with
`value`; `Err("message")` rejects it, and the UI shows the message as is with
`errorText(e)`. Tauri maps argument names: the UI sends `{ runId }`, and Rust
receives `run_id`. Payload fields stay snake_case on both sides
(`is_translator`, `model_id`).

```mermaid
sequenceDiagram
  participant B as Button (ModelRow.svelte)
  participant A as models/api.ts
  participant C as set_translator (app: commands/models.rs)
  participant S as AppState / settings.json
  B->>A: setTranslator("hy-mt3-7b")
  A->>C: invoke("set_translator", { id })
  C->>C: config exists and has the translator role?
  alt yes
    C->>S: update_settings: translator_model = id (saved atomically)
    C-->>A: Ok(())
    A-->>B: promise resolves → refresh the list
  else no
    C-->>A: Err("Model X cannot translate")
    A-->>B: promise rejects → message shown next to the row
  end
```

**An event is Rust telling the UI that something happened.** A long job is
still started by a command; events report on it while it runs. The UI
subscribes with a wrapper such as `onDownloadProgress(handler)` (it wraps
`listen`) when a page mounts, and unsubscribes when it unmounts.

There are two shapes of long job:

- **The command waits for the job.** `download_model` only returns when the
  file is complete. Meanwhile it emits `model-download` with
  `{ id, done, total }` about 5 times a second (a `Throttle`), plus one final
  event. The Models page turns these into a progress bar.
- **The command starts the job and returns at once.** `run_eval` starts the
  run in the background and returns its run id immediately. The run emits
  `eval-progress` (`{ model_id, done, total }`) after each line, and
  `eval-done` (`{ run_id, error }`) at the end. The Model test page listens
  for both, so it also notices a run that ends before `run_eval` has replied.

```mermaid
sequenceDiagram
  participant P as EvalPage.svelte
  participant R as Rust: app commands/eval.rs
  participant T as background run (run_models)
  P->>P: on mount: listen eval-progress, eval-done
  P->>R: invoke("run_eval", { models })
  R->>T: spawn the run (sets eval_running)
  R-->>P: Ok(run_id)
  loop each model, each line
    T-->>P: emit eval-progress { model_id, done, total }
  end
  T-->>P: emit eval-done { run_id, error }
  P->>R: invoke("get_judging", { runId })
```

**All commands and events today:**

| Module | Command | Returns | What it does |
|---|---|---|---|
| models | `list_models` | `ModelStatus[]` | Every config with its location (file / endpoint / missing), loaded flag and translator flag |
| models | `set_model_file` | — | Save a GGUF path for a model |
| models | `set_model_endpoint` | — | Save or clear a server URL for a model |
| models | `download_model` | — | Download the GGUF into the app models folder; emits `model-download` |
| models | `load_model` | — | Start `llama-server` with the model (refused during a model test) |
| models | `unload_model` | — | Stop the running server (refused during a model test) |
| models | `set_translator` | — | Choose the translator (must have the translator role) |
| eval | `run_eval` | run id | Start a model test in the background; emits `eval-progress`, `eval-done` |
| eval | `eval_running` | `bool` | Whether a test is running |
| eval | `list_eval_runs` | `EvalRunInfo[]` | Past runs with line and judged counts |
| eval | `get_judging` | `JudgeItem[]` | Lines with outputs under blind labels A, B, C |
| eval | `save_rating` | — | Save the scores and best pick for one line |
| eval | `eval_summary` | `ModelSummary[]` | Per-model averages, wins, failures and timings |
| library | `list_games` | `GameList` | The games folder path and each game with its Brief's counts (or the error reading it) |
| library | `get_brief` | `Brief` | One game's card, cast, glossary and story |

| Event | Payload | Sent by | When |
|---|---|---|---|
| `model-download` | `{ id, done, total }` | `download_model` | ~5 per second while downloading, plus a final one |
| `eval-progress` | `{ model_id, done, total }` | a running model test | After each translated line |
| `eval-done` | `{ run_id, error }` | a running model test | When the run ends; `error` is set if it could not be saved |

## 4. Key flows

**Load a model (built).** UI `load_model(id)` → `resolve` finds the location
(settings endpoint → settings file → config endpoint → app models folder → HF
cache) → `ModelRunner::ensure` stops any other server, starts `llama-server`
on a free port, waits for `/health` → the endpoint is ready for `llm`.

**Translator test (built).** `run_eval(models)` sets `eval_running` (blocks
load/unload) → for each model: `ensure`, then translate each fixture line with
`translate_lines`, timed → run saved → `get_judging` serves outputs under
labels A/B/C in a per-line stable order → `save_rating` per line →
`eval_summary` maps labels back to models.

**Prepare (planned).** Document → clean numbered text → model annotates line
numbers (groups, dialogue, speakers) → code builds the ordered script →
map/reduce knowledge (characters + forms of address, terms, summaries) →
pre-translate in story order. No required review step (ADR-0014).

**Brief (built, outside the app).** For FFT the knowledge is written by
Claude from the whole script as a *Brief* (Cast, Glossary, Story) in
`data/games/fft/` (ADR-0019); Hieu may correct it. `tools/brief/apply-brief.mjs`
fills the translator-test fixture's context from it, scene by scene, so a
line only sees what the story has shown so far. See `tools/brief/README.md`.
Copied into the app data folder (`games/<id>/`), the Brief is shown read-only
in the app: Library → Open Brief (`list_games`, `get_brief`).

**Play (planned).** Phone photo → preprocess → OCR (CPU) → fuzzy match near
the last line → stored gloss in under 8 s, or a live translation with the
context layers. Play pre-empts Prepare on the GPU (ADR-0005).

## 5. Where data lives

| Data | Location | In git? |
|---|---|---|
| Code, docs, model configs | repo | yes |
| Settings, downloaded models, eval fixture and runs, games and their Briefs (`games/<id>/`) | `%APPDATA%\dev.hieu.bluecodex\` | no |
| Personal working files | `data/` | no (gitignored) |
| A game's Brief, working copy (cast, glossary, story) | `data/games/<game>/` | no (gitignored) |
| Specs, plans, handoff | `docs/superpowers/` | no (local only) |
| `llama-server` binaries | `backend/crates/blue-codex-app/binaries/` (fetched by script) | no |
