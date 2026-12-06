# Blue Codex — Handoff for the next agent

Written 2026-12-06. Read this first, then `.claude/CLAUDE.md` (code layout, module docs, skills), the spec and Plan 1.

## 1. Where things stand

- **Design: done and approved.** Spec: `docs/superpowers/specs/2026-12-06-blue-codex-phase1-design.md` (commit `cac7829`).
- **Plan 1: implemented and merged into `main`** (PR #1, branch `plan-1-foundation`) (subagent-driven, reviewed per task and as a whole): `docs/superpowers/plans/2026-12-06-blue-codex-01-foundation-and-model-test.md`.
  - The app shell, model settings (find, download, load, external server), the `llama-server` runner and the blind side-by-side model test all work; `README.md` has setup, test and build commands.
  - App data (settings, models, the eval fixture and runs) lives in `%APPDATA%\dev.hieu.bluecodex\`, never in the repo.
- **Next: Hieu's Step 6 of Task 7** (the only step of Plan 1 left):
  1. `npm run dev` → Settings → download Hy-MT3-7B and TranslateGemma-12B.
  2. Model test → run all three translators, then judge the 30 lines blind.
  3. Record the Results table (scores and timings only, no game text) in `docs/superpowers/notes/2026-translator-test.md`, and keep the winner as the translator.
- **Then:** write and run Plan 2 (Prepare) and Plan 3 (Play) with the chosen translator.
- **Code layout:** feature modules on both sides (`core/src/modules/<feature>`, `frontend/src/lib/modules/<feature>`), each top-level folder with a `docs/` folder, and project skills in `.claude/skills/`. See `.claude/CLAUDE.md`.

## 2. What Blue Codex is

- **What it is:** a standalone personal Windows app, **not** part of The Nocturnal Athenaeum. It translates English game dialogue into Vietnamese, using knowledge of the story.
- **First game:** Final Fantasy Tactics – The Ivalice Chronicles on Switch, played in **Enhanced** mode.
- **Phase 1:**
  - **Prepare:** the user gives one document per game (the wiki script page). The app builds knowledge from it automatically, with no review step: characters, how they address each other, terms, scenes. It then pre-translates the script in story order.
  - **Play:** the user takes a phone photo of the TV through a LAN web page. The app does OCR, fuzzy-matches the photo against the script, and shows the translation on the phone. The user can correct it; a correction marks the affected glosses stale and re-translates them.
- **Phase 2:** real-time capture through a capture card. Not planned yet.
- **Success criteria:** under 8 s per matched line; 18 of 20 captures matched.

## 3. Decisions already made by Hieu (do not reopen)

- **Stack:**
  - **Tauri 2 + Svelte 5** (SvelteKit SPA, adapter-static) with a Rust core.
  - Hieu wanted popular frameworks and something other than his usual Python + React.
  - Laravel Rust was considered and rejected; it is still in beta.
- **Model runner:**
  - The app launches **`llama-server` itself** as a Tauri sidecar.
  - It holds one model on the GPU at a time (16 GB VRAM).
  - Play has priority over Prepare.
- **Model-file lookup order:** saved setting → the app's models folder → the HF cache → a file the user picks → download. A model can also point at an external OpenAI-compatible server by URL.
- **Default local model:** `unsloth/Qwen3.8-27B-GGUF`, file `Qwen3.8-27B-UD-Q3_K_XL.gguf`.
- **Translator candidates:** Qwen, Hy-MT3-7B and TranslateGemma-12B. A blind side-by-side test (Plan 1, Task 7) picks the winner, so Plans 2 (Prepare) and 3 (Play) are written **after** that test.
- **Game mode:** Enhanced. An open risk: check early that the wiki text matches Enhanced-mode dialogue.
- **Visual style:**
  - Dithered imagery: 8×8 Bayer, three tones (deep blue, lapis, gold). Hieu loves it.
  - Night-blue + gold palette.
  - Smooth scroll inspired by hermes-agent.nousresearch.com.
  - Hieu **disliked** the "manuscript × terminal" board D: its monospace font and structure. Avoid a terminal-style look.

## 4. Design resources

- **Design System artifact** (tokens, components, brand book): https://claude.ai/artifact/XW8RC3STFRQJ7encQgrvTT
  - Tokens and components: `tokens.json`, `components/bundle.css` with the `bc-*` classes.
  - Fonts: Cormorant Garamond (display), Mona Sans (UI; condensed via `font-stretch: 75%`), Literata (Vietnamese reading), JetBrains Mono (code only).
  - Key colours:
    - Grounds: night-100 `#0e1530`, field-700 `#121c66`.
    - Lapis `#7f8fd6`, ink `#ece6d6`, gold `#d9ae55`.
    - line-strong `#5e6eab`, kept at 3:1 contrast or better.
  - Motion: 150 ms hovers, 700 ms reveals.
- **Screens canvas:** https://claude.ai/artifact/HWL9wkXJk7bvYvjjM2u6UT
  - Boards S1 Library, S2 Add Document, S3 Build Knowledge, S4 Connect Phone, S5 Phone Flow (Capture / Reading / Result / Edit), plus the hero image.
- **Warning:** the image generators and design-system source files live only in the previous session's temp scratchpad (`%LOCALAPPDATA%\Temp\claude\…\scratchpad\gen` and `…\ds`). They may be gone. The artifacts above are the durable copy: read tokens and CSS from them (artifact `read_file` / `list_files` tools), or regenerate the dither with numpy if needed.

## 5. Rules to keep

- **Language:** reply and write files in **English**, even when Hieu writes in Vietnamese.
- **Who Hieu is:** a frontend developer who cares a lot about design. Keep messages concise and plain, and show visuals rather than describing them.
- **Personal data:** game scripts, the eval fixture and translations are **personal use only**. They live under `data/`, which is gitignored. Never commit or publish them.
- **No bundled binaries:** never commit or bundle model weights. `llama-server` binaries are fetched by a script.
- **Docker:** none on this machine.
- **Commits:** commit only when the plan's steps or Hieu say so. End commit messages with the Co-Authored-By line for the model you are running on.
- **Spending:** don't buy anything without confirming first.
- **Unsure how Hieu wants something?** He prefers a recommendation with a short reason over a long menu of options.
