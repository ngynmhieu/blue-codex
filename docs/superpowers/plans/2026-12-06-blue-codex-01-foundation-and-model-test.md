# Blue Codex · Plan 1: Foundation and translator test — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An installable Blue Codex desktop app that finds, downloads and runs local models, translates lines with story context, and lets Hieu run the blind side-by-side test that picks the translator model.

**Architecture:** Tauri 2 app. A SvelteKit (SPA, adapter-static) frontend styled with the Blue Codex design tokens talks to a Rust core through Tauri commands and events. The Rust core owns model configs, file resolution and download, a `ModelRunner` that launches the bundled `llama-server` sidecar (one model on the GPU at a time), an OpenAI-compatible LLM client, the context-aware `translate_lines` used by every later plan, and the evaluation runner.

**Tech Stack:** Tauri 2, Rust (stable, edition 2021), tokio, reqwest, serde/serde_json, schemars, thiserror, async-trait, rand + rand_chacha, tauri-plugin-shell, tauri-plugin-dialog; dev: tempfile, wiremock. Svelte 5 + SvelteKit + TypeScript + Vite; dev: vitest, @testing-library/svelte, jsdom.

**Spec:** `docs/superpowers/specs/2026-12-06-blue-codex-phase1-design.md` (sections 5, 7.4, 7.6, 8, 11). Visual reference: Blue Codex Design System (https://claude.ai/artifact/XW8RC3STFRQJ7encQgrvTT) and the screens canvas (https://claude.ai/artifact/HWL9wkXJk7bvYvjjM2u6UT).

**Later plans** (written after this one ships, because the chosen translator changes them): Plan 2 Prepare pipeline (ingest, structure, knowledge, pre-translate, Library/Prepare screens). Plan 3 Play (phone server, pairing, OCR, matching, corrections, phone screens).

## Global Constraints

- Windows 11, x64. No Docker. Everything runs as plain processes.
- Hardware: 16 GB VRAM, so **only one large model is loaded at a time**; the runner stops the current server before starting another.
- Local model default: `unsloth/Qwen3.8-27B-GGUF`, file `Qwen3.8-27B-UD-Q3_K_XL.gguf`, `n_gpu_layers: -1`, `n_ctx: 16384`.
- Model weights are never bundled or committed. `llama-server` binaries are fetched by a script, not committed.
- Game scripts and translations are personal use only: everything under `data/` is gitignored and never leaves the machine.
- Vietnamese must keep full diacritics end to end (UTF-8 everywhere, fonts with Vietnamese coverage).
- All colors, fonts, radii and spacing come from the design tokens (CSS variables). No hard-coded hex values in components.
- Fonts: Cormorant Garamond (display), Mona Sans (UI; condensed via `font-stretch: 75%`), Literata (Vietnamese reading), JetBrains Mono (code). Bundled locally; the app works offline.
- Paths may contain spaces and non-ASCII characters (the repo lives under OneDrive\Desktop).
- Model servers bind to `127.0.0.1` only.

## Review Focus

1. **Model path with spaces or Vietnamese characters** (e.g. `D:\Mô hình\Qwen 27B.gguf`): `llama-server` must receive it as one argument and start. Test in Task 4.
2. **`llama-server` dies at startup** (out of VRAM, missing CUDA DLL): `ensure` must fail within the health timeout with the last stderr lines in the error, never hang. Test in Task 4.
3. **Download interrupted halfway:** the next attempt resumes from the `.part` file with an HTTP Range request, and a partial file is never left under the final `.gguf` name. Test in Task 3.
4. **Model returns malformed JSON, the wrong number of lines or unknown ids:** one retry with the error fed back, then a per-line error; the eval records it as a failure (score 0) and carries on. Tests in Tasks 5 and 7.
5. **App closed while a model is loaded:** the child process is killed so VRAM is freed (no orphan `llama-server`). Test in Task 4 plus the exit hook in Task 6.

---

## File structure

```
blue-codex/
├─ package.json, svelte.config.js, vite.config.ts, tsconfig.json, vitest.config.ts
├─ .gitignore                      data/, src-tauri/binaries/*.exe|*.dll, node_modules, target
├─ models/                         model configs (committed, data only)
│  ├─ qwen3.8-27b.json
│  ├─ hy-mt3-7b.json
│  └─ translategemma-12b.json
├─ scripts/fetch-llama-server.ps1  downloads a pinned llama.cpp CUDA release into src-tauri/binaries
├─ data/eval/                      (gitignored) fft-30.jsonl fixture, runs/
├─ src/                            SvelteKit SPA
│  ├─ app.html, app.css            imports styles below
│  ├─ lib/styles/tokens.css        CSS variables from the design system tokens
│  ├─ lib/styles/components.css    bc-* classes from the design system bundle.css
│  ├─ lib/api.ts                   typed wrappers over invoke()/listen()
│  ├─ lib/components/Nav.svelte
│  ├─ routes/+layout.svelte, +layout.ts (ssr=false, prerender=false)
│  ├─ routes/+page.svelte          Library placeholder
│  ├─ routes/settings/models/+page.svelte
│  └─ routes/eval/+page.svelte     run → judge → results
└─ src-tauri/
   ├─ Cargo.toml, tauri.conf.json, capabilities/default.json, build.rs
   ├─ binaries/README.md           pinned llama.cpp tag + how to fetch
   └─ src/
      ├─ main.rs, lib.rs           builder, state, command registration, exit hook
      ├─ settings.rs               user overrides persisted to app data
      ├─ models/{mod,config,resolve,download,runner}.rs
      ├─ llm/{mod,openai,translate}.rs
      ├─ eval/{mod,fixture,run,score}.rs
      └─ commands.rs               all #[tauri::command]s
```

---

### Task 1: App shell with design tokens

**Files:**
- Create: scaffold via `npm create tauri-app@latest` (template **svelte-ts**, package manager npm, identifier `dev.hieu.bluecodex`, app name `Blue Codex`), then `src/lib/styles/tokens.css`, `src/lib/styles/components.css`, `src/lib/components/Nav.svelte`, `src/routes/+layout.svelte`, `src/routes/+layout.ts`, `src/routes/+page.svelte`, `.gitignore`, `vitest.config.ts`
- Test: `src/lib/components/Nav.test.ts`

**Interfaces:**
- Produces: `Nav.svelte` with prop `active: 'library' | 'prepare' | 'play' | 'settings'`; global CSS variables `--night-000…--warn`, `--font-display|ui|read|code`, `--space-*`, `--radius-*`; classes `bc-btn`, `bc-btn--primary|inverse|outline|ghost`, `bc-label`, `bc-tabs`, `bc-tab`, `bc-status`, `bc-line*`, `bc-feature*`, `bc-field*`, `bc-drop`, `bc-faq`, `bc-reveal`.

- [ ] **Step 1: Scaffold and confirm it runs.** Run `npm create tauri-app@latest blue-codex-app -- --template svelte-ts --manager npm`, move its contents into the repo root (keep `docs/`), `npm install`, then `npm run tauri dev`. Expected: a window opens with the template page.
- [ ] **Step 2: Tokens and components.** Write `tokens.css` as `:root { … }` with every token from the design system's `project/tokens.json` (colors, spacing, radius, `--font-*` families) and `components.css` as the design system's `components/bundle.css` minus its `@import`. Install fonts locally: `npm i @fontsource/cormorant-garamond @fontsource-variable/literata @fontsource-variable/mona-sans @fontsource/jetbrains-mono` (if a package name does not resolve, vendor the woff2 from Google Fonts into `src/lib/fonts/` with an `@font-face`). Import all in `app.css`; `body` uses `--night-100` and `--font-ui`.
- [ ] **Step 3: Write the failing test** `Nav.test.ts`:
```ts
it('renders the three sections and marks the active one', () => {
  render(Nav, { active: 'library' });
  expect(screen.getByText('Library')).toHaveAttribute('aria-current', 'page');
  expect(screen.getByText('Prepare')).not.toHaveAttribute('aria-current');
  expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings/models');
});
```
- [ ] **Step 4: Run it to verify it fails.** `npx vitest run src/lib/components/Nav.test.ts` → FAIL (component missing).
- [ ] **Step 5: Implement `Nav.svelte`** matching the screens' top bar: icon + "Blue Codex" wordmark left, `Library · Prepare · Play` centre (condensed caps, gold underline on active), Settings link and a `bc-status` slot right. `+layout.svelte` renders Nav + `<slot/>`; `+layout.ts` exports `ssr = false`.
- [ ] **Step 6: Run tests to verify they pass.** `npx vitest run` → PASS. `npm run tauri dev` → window shows the night-blue shell with the nav.
- [ ] **Step 7: Commit.** `git add -A && git commit -m "feat: Tauri + Svelte shell with Blue Codex tokens"`

### Task 2: Model configs, settings and file resolution

**Files:**
- Create: `models/qwen3.8-27b.json`, `models/hy-mt3-7b.json`, `models/translategemma-12b.json`, `src-tauri/src/models/{mod,config,resolve}.rs`, `src-tauri/src/settings.rs`
- Test: unit tests inside `config.rs`, `resolve.rs`, `settings.rs` (`#[cfg(test)]`)

**Interfaces:**
- Produces:
  - `ModelConfig { id: String, name: String, roles: Vec<Role>, hf_repo: Option<String>, gguf_file: Option<String>, n_ctx: u32, n_gpu_layers: i32, extra_args: Vec<String>, endpoint_url: Option<String>, request_extra: Option<serde_json::Value> }`, `enum Role { Builder, Translator }` (serde lowercase)
  - `load_configs(dir: &Path) -> Result<Vec<ModelConfig>, ConfigError>` (sorted by id; duplicate id is an error)
  - `Settings { model_files: HashMap<String, PathBuf>, model_endpoints: HashMap<String, String>, translator_model: Option<String> }`, `Settings::load(path) -> Settings` (missing or corrupt file → default), `Settings::save(&self, path) -> io::Result<()>`
  - `SearchPaths { app_models_dir: PathBuf, hf_cache_dirs: Vec<PathBuf> }`, `SearchPaths::from_env(app_models_dir) -> Self`
  - `enum ModelLocation { File(PathBuf), Endpoint(String), Missing }`, `resolve(cfg, settings, paths) -> ModelLocation`

- [ ] **Step 1: Write configs.** Qwen uses the Global Constraints values, roles `["builder","translator"]`, `request_extra: {"chat_template_kwargs": {"enable_thinking": false}}`. For Hy-MT3-7B and TranslateGemma-12B, search Hugging Face for a GGUF build that fits 16 GB at Q4_K_M or better, and record the exact `hf_repo` and `gguf_file`, role `["translator"]`, `n_ctx: 8192`.
- [ ] **Step 2: Write failing tests.**
  - `load_configs_reads_all_and_rejects_duplicate_ids`: a temp dir with two valid files → 2 configs sorted; adding a third with a duplicate id → `ConfigError::DuplicateId`.
  - `resolve_prefers_settings_endpoint_then_file_then_config_endpoint`: the order is settings endpoint → settings file (only if it exists) → `cfg.endpoint_url` → `app_models_dir/<gguf_file>` → HF cache → `Missing`.
  - `resolve_finds_file_in_hf_cache_snapshot`: create `<cache>/models--unsloth--Qwen3.8-27B-GGUF/snapshots/abc123/Qwen3.8-27B-UD-Q3_K_XL.gguf` → `File(that path)`.
  - `resolve_ignores_settings_file_that_no_longer_exists` → falls through to the next source.
  - `settings_roundtrip_and_corrupt_file_gives_default`.
- [ ] **Step 3: Run to verify they fail.** `cargo test --manifest-path src-tauri/Cargo.toml models:: settings::` → FAIL (not defined).
- [ ] **Step 4: Implement.** `from_env` adds `HF_HUB_CACHE`, `HF_HOME\hub`, and `%USERPROFILE%\.cache\huggingface\hub`, in that order, keeping only those that exist. Cache lookup: `models--{org}--{name}` with `/` → `--`, and any `snapshots/*/<gguf_file>`.
- [ ] **Step 5: Run tests to verify they pass.** Same command → PASS.
- [ ] **Step 6: Check on Hieu's machine.** Run a scratch `cargo test -- --ignored print_resolution` (an `#[ignore]` test that prints `resolve` for the Qwen config with real `from_env`). Expected: `File(…Qwen3.8-27B-UD-Q3_K_XL.gguf)`. If it prints `Missing`, find where the Athenaeum `models` service stores weights (its `.env` `HF_HOME` or config) and add that root to `from_env`.
- [ ] **Step 7: Commit.** `git commit -m "feat: model configs, settings and file resolution"`

### Task 3: Model download with resume

**Files:**
- Create: `src-tauri/src/models/download.rs`
- Test: `#[cfg(test)]` in `download.rs` using `wiremock`

**Interfaces:**
- Consumes: `ModelConfig` (Task 2)
- Produces: `download(cfg: &ModelConfig, dest_dir: &Path, base_url: &str, on_progress: impl Fn(u64, Option<u64>) + Send) -> Result<PathBuf, DownloadError>`; `base_url` is `https://huggingface.co` in production; the URL is `{base_url}/{hf_repo}/resolve/main/{gguf_file}`.

- [ ] **Step 1: Write failing tests.**
  - `download_writes_part_then_renames`: the mock serves 1 MB → the final file exists with the right size, no `.part` remains, and `on_progress` was called with monotonic byte counts ending at the total.
  - `download_resumes_from_part_with_range`: a pre-existing 400 KB `.part` → the mock expects header `Range: bytes=409600-`, answers 206 with the rest → the final file matches the full content.
  - `download_failure_keeps_part_and_never_creates_final_name`: the mock returns 500 halfway (or a truncated body) → `Err`, the `.part` exists, the final path does not.
  - `download_errors_when_config_has_no_repo`.
- [ ] **Step 2: Run to verify they fail.** `cargo test --manifest-path src-tauri/Cargo.toml models::download` → FAIL.
- [ ] **Step 3: Implement** with `reqwest` streaming (`bytes_stream`), appending to `.part`, rename on completion. If the server ignores Range (200 instead of 206), restart from zero.
- [ ] **Step 4: Run tests to verify they pass.** → PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat: resumable model download"`

### Task 4: Model runner (llama-server sidecar, one GPU owner)

**Files:**
- Create: `src-tauri/src/models/runner.rs`, `scripts/fetch-llama-server.ps1`, `src-tauri/binaries/README.md`
- Modify: `src-tauri/tauri.conf.json` (`bundle.externalBin: ["binaries/llama-server"]`), `capabilities/default.json` (shell sidecar permission)
- Test: `#[cfg(test)]` in `runner.rs` with a fake spawner

**Interfaces:**
- Consumes: `ModelConfig`, `ModelLocation` (Task 2)
- Produces:
  - `trait Spawner: Send + Sync { fn spawn(&self, args: Vec<String>) -> Result<Box<dyn ServerProcess>, RunnerError>; }`
  - `trait ServerProcess: Send { fn kill(&mut self); fn has_exited(&mut self) -> bool; fn stderr_tail(&self) -> String; }`
  - `struct Endpoint { base_url: String, model_id: String }`
  - `ModelRunner::new(spawner: Arc<dyn Spawner>, health_timeout: Duration) -> Self`
  - `async fn ensure(&self, cfg: &ModelConfig, loc: &ModelLocation) -> Result<Endpoint, RunnerError>`, `async fn stop(&self)`, `fn current(&self) -> Option<String>`
  - `SidecarSpawner` (production `Spawner` using tauri-plugin-shell `sidecar("llama-server")`, keeps the last 50 stderr lines)

- [ ] **Step 1: Fetch script.** `fetch-llama-server.ps1` downloads a **pinned** llama.cpp Windows CUDA 12 release (record the tag in `binaries/README.md`), extracts `llama-server.exe` as `src-tauri/binaries/llama-server-x86_64-pc-windows-msvc.exe` plus its DLLs next to it. Run it; expected: `llama-server-x86_64-pc-windows-msvc.exe --version` prints the pinned build.
- [ ] **Step 2: Write failing tests** (fake spawner records args; fake process can be told to serve `/health` on the port in its args via a tiny axum/wiremock server, or to exit at once with stderr text):
  - `ensure_starts_server_with_args_and_waits_for_health`: args contain `-m <path>` as **one** element even when the path is `C:\Mô hình\Qwen 27B.gguf`, plus `--host 127.0.0.1 --port <free> -c 16384 -ngl -1 --jinja` and `extra_args`; returns `Endpoint{ base_url: "http://127.0.0.1:<port>", model_id: "qwen3.8-27b" }`.
  - `ensure_same_model_twice_reuses_process`: spawn called once.
  - `ensure_other_model_kills_previous_first`: first process killed before the second spawn.
  - `ensure_reports_stderr_when_process_exits`: the fake exits with stderr "CUDA error: out of memory" → `RunnerError::Exited(msg)` containing that text, well before the timeout.
  - `ensure_times_out`: health never ready → `RunnerError::HealthTimeout` after the configured timeout (use 300 ms in tests).
  - `endpoint_location_needs_no_process`: `ModelLocation::Endpoint(url)` → returns that url, spawn not called.
  - `missing_location_is_an_error`.
  - `drop_kills_running_process`.
- [ ] **Step 3: Run to verify they fail.** `cargo test --manifest-path src-tauri/Cargo.toml models::runner` → FAIL.
- [ ] **Step 4: Implement.** State behind a `tokio::sync::Mutex` (one owner). Free port from binding `127.0.0.1:0`. Poll `GET {base}/health` every 500 ms until 200; check `has_exited` each loop. Production `health_timeout` = 180 s.
- [ ] **Step 5: Run tests to verify they pass.** → PASS.
- [ ] **Step 6: Manual check on the real GPU.** An `#[ignore]` test `real_qwen_starts` resolves Qwen and calls `ensure` with `SidecarSpawner`. Expected: healthy in under 180 s; `nvidia-smi` shows about 13–14 GB used; after `stop()` the VRAM is freed.
- [ ] **Step 7: Commit.** `git commit -m "feat: llama-server sidecar runner with single GPU owner"`

### Task 5: LLM client and context-aware translation

**Files:**
- Create: `src-tauri/src/llm/{mod,openai,translate}.rs`
- Test: `#[cfg(test)]` in `openai.rs` (wiremock) and `translate.rs` (fake provider)

**Interfaces:**
- Consumes: `Endpoint`, `ModelConfig.request_extra`
- Produces (Plans 2 and 3 reuse all of this):
  - `struct Message { role: Role, content: String }` (`system|user|assistant`)
  - `struct ChatRequest { messages: Vec<Message>, json_schema: Option<serde_json::Value>, temperature: f32, max_tokens: u32 }`
  - `#[async_trait] trait LlmProvider: Send + Sync { async fn chat(&self, req: ChatRequest) -> Result<String, LlmError>; }`
  - `OpenAiCompatible::new(base_url: String, model: String, extra: Option<Value>)`: `POST {base}/v1/chat/completions` with `response_format: {type: "json_schema", json_schema: {name: "glosses", schema, strict: true}}` when a schema is given, merging `extra` into the body
  - `TranslationContext { game_card: String, characters: Vec<CharacterNote>, terms: Vec<TermNote>, story_so_far: String, scene_summary: String, examples: Vec<Example> }`, `CharacterNote { name, description, addresses: Vec<AddressForm> }`, `AddressForm { to: String, vi_self: String, vi_other: String }`, `TermNote { en, vi }`, `Example { en, vi }`
  - `LineIn { id: String, speaker: Option<String>, text: String }`, `Gloss { id: String, speaker: Option<String>, vi: String, notes: Option<String> }`
  - `build_messages(ctx: &TranslationContext, lines: &[LineIn], target_lang: &str) -> Vec<Message>`
  - `translate_lines(p: &dyn LlmProvider, ctx: &TranslationContext, lines: &[LineIn]) -> Result<Vec<Result<Gloss, LineError>>, LlmError>`

- [ ] **Step 1: Write failing tests.**
  - `openai_sends_schema_and_extra_and_returns_content` (wiremock asserts the body has `response_format.json_schema.schema` and `chat_template_kwargs.enable_thinking == false`; returns `choices[0].message.content`).
  - `openai_maps_http_error_to_llm_error` (500 → `LlmError::Http`, connection refused → `LlmError::Unreachable`).
  - `build_messages_orders_context_layers`: in the user message, the indexes of game card < characters < terms < story so far < scene < examples < lines (spec 7.4); only terms whose `en` appears in a line are included; Vietnamese in examples survives byte-for-byte (`"Cậu ngốc thật đấy"`).
  - `translate_returns_one_gloss_per_line_in_order`.
  - `translate_retries_once_on_bad_json_with_error_fed_back`: the first reply is `not json`, the second valid → OK, and the second request contains the parse error text.
  - `translate_marks_missing_or_unknown_ids_as_line_errors`: valid JSON missing id `l2` → result for `l2` is `Err(LineError::Missing)`, the others OK.
- [ ] **Step 2: Run to verify they fail.** `cargo test --manifest-path src-tauri/Cargo.toml llm::` → FAIL.
- [ ] **Step 3: Implement.** Schema (via `schemars` from `Vec<Gloss>` wrapped as `{ "glosses": [...] }`). The system prompt states: translate into natural Vietnamese for a game player, keep each character's forms of address, use the given term renderings exactly, keep names untranslated unless a term says otherwise, return only JSON. `temperature: 0.3`, `max_tokens: 2048`.
- [ ] **Step 4: Run tests to verify they pass.** → PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat: OpenAI-compatible client and context-aware translate_lines"`

### Task 6: Models screen and app wiring

**Files:**
- Create: `src-tauri/src/commands.rs`, `src/lib/api.ts`, `src/routes/settings/models/+page.svelte`, `src/routes/settings/models/ModelRow.svelte`
- Modify: `src-tauri/src/lib.rs` (state: configs, settings path, `ModelRunner` with `SidecarSpawner`; register commands; `RunEvent::Exit` → `runner.stop()`)
- Test: `src/routes/settings/models/ModelRow.test.ts`; Rust unit test for `model_statuses`

**Interfaces:**
- Consumes: Tasks 2–4
- Produces commands (and matching `api.ts` wrappers): `list_models() -> Vec<ModelStatus>` where `ModelStatus { id, name, roles, location: "file" | "endpoint" | "missing", detail: Option<String>, loaded: bool, is_translator: bool }`; `set_model_file(id, path)`; `set_model_endpoint(id, url: Option<String>)`; `download_model(id)` emitting event `model-download` `{ id, done, total }`; `load_model(id)`; `unload_model()`; `set_translator(id)`. Pure helper `model_statuses(configs, settings, paths, current) -> Vec<ModelStatus>`.

- [ ] **Step 1: Write failing tests.**
  - Rust `model_statuses_reports_location_and_translator`.
  - `ModelRow.test.ts`: a `missing` model shows the buttons **Download** and **Choose file…** and the text "Not found on this PC"; a `file` model shows its path and **Load**; a downloading model shows a progress bar with `aria-valuenow` equal to its percentage; the translator shows a gold "Translator" label.
- [ ] **Step 2: Run to verify they fail.** `npx vitest run src/routes/settings` and `cargo test … commands::` → FAIL.
- [ ] **Step 3: Implement.** Page layout from the design system: `bc-label` "Settings / Models", display title "Models", one row per model (name, role labels, status dot, path or URL, actions), and a "Use a running server…" field per row. Choose file uses tauri-plugin-dialog filtered to `*.gguf`.
- [ ] **Step 4: Run tests to verify they pass.** → PASS.
- [ ] **Step 5: Manual check.** `npm run tauri dev` → Settings shows Qwen as found (from Task 2's check); **Load** starts it (status "Loaded"); closing the window frees VRAM (`nvidia-smi`).
- [ ] **Step 6: Commit.** `git commit -m "feat: Models settings screen and app wiring"`

### Task 7: Side-by-side translator test

**Files:**
- Create: `data/eval/fft-30.jsonl` (gitignored), `src-tauri/src/eval/{mod,fixture,run,score}.rs`, `src/routes/eval/+page.svelte`, `src/routes/eval/JudgeLine.svelte`
- Modify: `commands.rs`, `api.ts`, `Nav.svelte` (a small "Model test" link under Settings)
- Test: Rust tests in `fixture.rs`, `run.rs`, `score.rs`; `src/routes/eval/JudgeLine.test.ts`

**Interfaces:**
- Consumes: `ModelRunner`, `resolve`, `OpenAiCompatible`, `translate_lines`, `TranslationContext`, `set_translator`
- Produces:
  - Fixture line: `EvalLine { id, scene: String, speaker: String, listener: Option<String>, en: String, kind: "archaic" | "address" | "term", context: TranslationContext }`; `load_fixture(path) -> Result<Vec<EvalLine>, FixtureError>` (rejects duplicate ids and empty `en`)
  - `EvalRun { id: String, created: String, models: Vec<String>, outputs: Vec<EvalOutput> }`, `EvalOutput { line_id, model_id, vi: Option<String>, error: Option<String>, ms: u64 }`, saved to `data/eval/runs/<id>.json`
  - `blind_order(run_id: &str, line_id: &str, models: &[String]) -> Vec<String>` (seeded shuffle: `ChaCha8Rng` seeded from a hash of `run_id + line_id`)
  - Ratings `{ line_id: { scores: { model_id: 0..=3 }, best: Option<model_id> } }` saved to `data/eval/runs/<id>.ratings.json`; scale **0** failed/missing, **1** wrong meaning, **2** understandable, **3** natural and right tone
  - `summarize(run: &EvalRun, ratings) -> Vec<ModelSummary { model_id, avg_score: f32, wins: u32, failures: u32, avg_ms: u64, p90_ms: u64 }>` sorted by `avg_score` desc
  - Commands: `run_eval(models: Vec<String>) -> String` (run id; event `eval-progress {model_id, done, total}`), `get_judging(run_id) -> Vec<JudgeItem>` (lines with outputs in blind order, labelled A/B/C), `save_rating(run_id, line_id, scores, best)`, `eval_summary(run_id) -> Vec<ModelSummary>`

- [ ] **Step 1: Build the fixture.** From the wiki page "Final Fantasy Tactics: The Ivalice Chronicles script" (Prologue to Chapter 2), pick 30 lines: 10 `archaic` (thou/thy/art, inverted syntax), 10 `address` (Ramza with Delita, Tietra, Dycedarg, Algus, Zalbaag), 10 `term` (Zodiac Stones, Hokuten, Nanten, Death Corps, Order of the Northern Sky, …). Each gets a hand-written `context`: a 1–2 sentence scene summary, speaker and listener notes (relationship, no Vietnamese pronouns, so the test measures the model's own judgement), and the term list. Keep it in `data/` only (personal use).
- [ ] **Step 2: Write failing tests.**
  - `fixture_loads_and_rejects_duplicates_and_empty_text`.
  - `blind_order_is_a_stable_permutation`: same inputs → same order; it contains every model exactly once; across the 30 lines no model is always first.
  - `run_eval_loads_each_model_once_in_sequence_and_records_timing` (fake runner and provider): ensure called once per model, in order; 30 outputs per model; `ms > 0`.
  - `run_eval_records_line_failures_and_continues`: the provider errors on one line → that output has `error` set and `vi: None`, the run completes.
  - `summarize_scores_failures_as_zero_and_counts_wins_and_p90`: fixed ratings give exact averages, wins, failures and p90 values.
  - `JudgeLine.test.ts`: shows the English line, speaker → listener and the scene note; shows three outputs labelled A, B, C **without model names**; clicking 0–3 on each and a "best" star calls `save_rating` with the right model ids; Next is disabled until all three are scored.
- [ ] **Step 3: Run to verify they fail.** `cargo test … eval::` and `npx vitest run src/routes/eval` → FAIL.
- [ ] **Step 4: Implement.** Lines are translated **one per call** with their own context, so latency is per line. The eval page has three states: **Run** (checkboxes for the three translator models, a progress bar per model, the time so far), **Judge** (one `JudgeLine` at a time, `n / 30`, keyboard: 0–3 for the focused card, Tab between cards, Enter for next), and **Results** (a table per model: average score, wins, failures, average and p90 seconds, then **Use as translator** calling `set_translator`). Model names appear only on Results.
- [ ] **Step 5: Run tests to verify they pass.** → PASS.
- [ ] **Step 6: Run the real test with Hieu.** `npm run tauri dev` → Model test → run all three (downloading the two new models first in Settings). Hieu judges all 30 lines blind. Expected: a Results table and a chosen translator saved in settings. Record the table in `docs/superpowers/notes/2026-translator-test.md` (scores and timings only, no game text).
- [ ] **Step 7: Commit.** `git add -A && git commit -m "feat: blind side-by-side translator test"` (the fixture stays out via .gitignore; check `git status` shows nothing under `data/`).

### Task 8: Installer build

**Files:**
- Modify: `src-tauri/tauri.conf.json` (`productName: "Blue Codex"`, Windows NSIS target, icons generated from the design system's `blue-codex-icon.svg` via `npx tauri icon`)
- Test: build and install check

- [ ] **Step 1: Generate icons.** Export `blue-codex-icon.svg` to a 1024 px PNG, then `npx tauri icon <png>`. Expected: `src-tauri/icons/` populated.
- [ ] **Step 2: Build.** `npm run tauri build`. Expected: `src-tauri/target/release/bundle/nsis/Blue Codex_<version>_x64-setup.exe`, with the sidecar and its DLLs included.
- [ ] **Step 3: Install and smoke test.** Run the installer → Start menu entry with the gold codex icon → app opens to Library → Settings finds Qwen → Load works → closing frees VRAM.
- [ ] **Step 4: Commit.** `git commit -m "build: Windows installer and app icons"`
