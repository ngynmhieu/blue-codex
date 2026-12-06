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

```mermaid
flowchart TB
  subgraph win[Tauri window]
    ui[frontend/<br/>SvelteKit SPA · Svelte 5]
  end
  subgraph proc[blue-codex-app.exe]
    be[backend/<br/>Rust · Tauri 2 · tokio]
  end
  llama[llama-server sidecar<br/>llama.cpp · CUDA]
  phonepage[Phone page<br/>light Svelte build · planned]
  axum[LAN server · Axum · planned]
  data[(App data dir<br/>%APPDATA%/dev.hieu.bluecodex)]
  cfg[(models/*.json<br/>bundled configs)]

  ui -- Tauri commands --> be
  be -- Tauri events --> ui
  be -- spawn / stop, HTTP /v1/chat --> llama
  phonepage -- photo upload, LAN + token --> axum --> be
  be --> data
  cfg --> be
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
called `x` lives in `backend/src/modules/x` and `frontend/src/lib/modules/x`,
and they talk only through Tauri commands and events (ADR-0011).

### Backend (`backend/src/`)

| Component | Status | Responsibility | Doc |
|---|---|---|---|
| `app/` | built | Tauri builder, `AppState`, `AppPaths`, command registration, stop the GPU on exit | [backend_guidelines](../backend/docs/backend_guidelines.md) |
| `shared/` | built | `write_atomic`, `Throttle` | — |
| `modules/models` | built | Model configs, file lookup, HF download, `ModelRunner` (+ Job Object) | [models](../backend/docs/modules/models.md) |
| `modules/llm` | built | `LlmProvider` trait, OpenAI-compatible client, translation prompt with context layers | [llm](../backend/docs/modules/llm.md) |
| `modules/eval` | built | Blind translator test: fixture, runs, blind order, ratings, summary | [eval](../backend/docs/modules/eval.md) |
| `modules/settings` | built | `settings.json`: model files, endpoints, chosen translator | [settings](../backend/docs/modules/settings.md) |
| `modules/prepare` | planned | Ingest → structure → knowledge → pre-translate (ADR-0014) | — |
| `modules/play` | planned | Photo → preprocess → OCR → fuzzy match → gloss or live translate; LAN server | — |
| `modules/library` | planned | Games, documents, per-game data folders (ADR-0016) | — |

Module dependencies go one way: `eval → llm, models`; `models → settings`;
`llm` depends on no other module. `app` depends on all of them; `shared` on
none.

### Frontend (`frontend/src/`)

| Component | Status | Responsibility | Doc |
|---|---|---|---|
| `routes/` | built | URLs only; each page mounts one module page | [frontend_guidelines](../frontend/docs/frontend_guidelines.md) |
| `lib/app/` | built | Shell: Nav and layout | — |
| `lib/shared/` | built | `invoke`/`listen`, `errorText`, design tokens and `bc-*` classes | [styling](../frontend/docs/styling_guidelines.md), [dithering](../frontend/docs/dithering_guidelines.md) |
| `lib/modules/models` | built | Models settings screen (`/settings/models`) | [models](../frontend/docs/modules/models.md) |
| `lib/modules/eval` | built | Model test: run, judge blind, results (`/eval`) | [eval](../frontend/docs/modules/eval.md) |
| `lib/modules/library`, `prepare`, `play` | placeholder | Screens S1–S5 from the design canvas | [library](../frontend/docs/modules/library.md) |

### Commands and events (the contract between the two sides)

| Module | Commands | Events |
|---|---|---|
| models | `list_models`, `set_model_file`, `set_model_endpoint`, `download_model`, `load_model`, `unload_model`, `set_translator` | `model-download` |
| eval | `run_eval`, `list_eval_runs`, `get_judging`, `save_rating`, `eval_summary`, `eval_running` | `eval-progress`, `eval-done` |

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
pre-translate in story order. No review step (ADR-0014).

**Play (planned).** Phone photo → preprocess → OCR (CPU) → fuzzy match near
the last line → stored gloss in under 8 s, or a live translation with the
context layers. Play pre-empts Prepare on the GPU (ADR-0005).

## 5. Where data lives

| Data | Location | In git? |
|---|---|---|
| Code, docs, model configs | repo | yes |
| Settings, downloaded models, eval fixture and runs | `%APPDATA%\dev.hieu.bluecodex\` | no |
| Personal working files | `data/` | no (gitignored) |
| Specs, plans, handoff | `docs/superpowers/` | no (local only) |
| `llama-server` binaries | `backend/binaries/` (fetched by script) | no |
