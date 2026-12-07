# Blue Codex

A personal Windows app that translates English game dialogue into Vietnamese, using what it knows of the story.
It runs local LLMs through a bundled `llama-server` (Tauri 2 + SvelteKit, Rust core).

## Layout

```
frontend/   SvelteKit SPA: routes, lib/app (shell), lib/shared, lib/modules/<feature>
backend/    Rust workspace: crates/blue-codex-core (logic), crates/blue-codex-app (Tauri)
models/     model configs (JSON), bundled with the app
scripts/    setup scripts
docs/       architecture.md (system overview) and adr/ (decision records)
.claude/    agent guide (CLAUDE.md) and project skills
```

Each of `frontend/`, `backend/` and `models/` has a `docs/` folder: start with its guideline, then
the doc of the feature you are changing.

## Prerequisites

- Rust stable with the MSVC toolchain (`rustup default stable-x86_64-pc-windows-msvc`)
- Visual Studio 2022 Build Tools with the "Desktop development with C++" workload
- Node.js 24

## Setup

```powershell
npm install
powershell -File scripts/fetch-llama-server.ps1   # llama-server + DLLs into backend/crates/blue-codex-app/binaries (not in git)
```

## Run

```powershell
npm run dev        # tauri dev: Vite + the Rust app
```

## Test

```powershell
npm test           # vitest (frontend) + cargo test (backend)
npm run check      # svelte-check
```

Real-GPU and real-data tests are `#[ignore]`d. They need the fetched binaries, the Qwen GGUF in the
Hugging Face cache, and (for the eval ones) `fft-30.jsonl` in the app data folder:

```powershell
cargo test --manifest-path backend/Cargo.toml print_resolution -- --ignored --nocapture
cargo test --manifest-path backend/Cargo.toml real_qwen_starts -- --ignored --nocapture
cargo test --manifest-path backend/Cargo.toml real_unicode_path_starts -- --ignored --nocapture
cargo test --manifest-path backend/Cargo.toml --test real_gpu real_translate_smoke -- --ignored --nocapture
cargo test --manifest-path backend/Cargo.toml --test real_gpu real_builtin_gemma_template -- --ignored --nocapture
cargo test --manifest-path backend/Cargo.toml real_fixture_is_well_formed -- --ignored
cargo test --manifest-path backend/Cargo.toml real_eval_one_line -- --ignored --nocapture
```

`real_unicode_path_starts` loads the model from `%TEMP%\bc-path-test\Mô hình\Qwen 27B.gguf`; create it first as
a hard link to the Qwen GGUF (`mklink /H`, same drive, no extra disk) and delete the link afterwards.

## Build

```powershell
npm run build
```

The installer lands in `backend/target/release/bundle/`.

## Where data lives

Everything the app writes lives in the app data folder, `%APPDATA%\dev.hieu.bluecodex\`, never in the repo:

- `settings.json`: model files, endpoints and the chosen translator (a corrupt file is kept as `settings.json.bad`)
- `models\`: downloaded GGUF models
- `eval\fft-30.jsonl`: the model test lines (hand-made, not in git)
- `eval\runs\`: model test runs and their ratings

## Note

Personal use only. Game scripts, the test lines and translations are never committed or published, and model
weights are never bundled.
