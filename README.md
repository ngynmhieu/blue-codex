# Blue Codex

A personal Windows app that shows a Nintendo Switch game from a capture card and puts the Vietnamese
translation of each English dialogue line under it, like subtitles. The translations are written ahead of
time by a top-tier agent (Claude Code) from the game's script and its **Brief** (cast, glossary, story).
The app has no translation model (ADR-0020). Tauri 2 + SvelteKit, Rust core.

**Today** the app lists your games and shows each game's Brief. **Phase 2** (planned) adds:

- the capture card in the window, with subtitles (ADR-0022);
- OCR and lookup during play (ADR-0023);
- the agent server the translating agent talks to (ADR-0021).

See `docs/architecture.md`.

## Layout

```
frontend/   SvelteKit SPA: routes, lib/app (shell), lib/shared, lib/modules/<feature>
backend/    Rust workspace: crates/blue-codex-core (logic), crates/blue-codex-app (Tauri)
tools/      dither/ (image generators), brief/ (the Brief's format)
docs/       architecture.md (system overview) and adr/ (decision records)
.claude/    agent guide (CLAUDE.md) and project skills
```

`frontend/` and `backend/` each have a `docs/` folder: start with its guideline, then the doc of the feature
you are changing.

## Prerequisites

- Rust stable with the MSVC toolchain (`rustup default stable-x86_64-pc-windows-msvc`)
- Visual Studio 2022 Build Tools with the "Desktop development with C++" workload
- Node.js 24

## Setup and run

```powershell
npm install
npm run dev        # tauri dev: Vite + the Rust app
```

## Test

```powershell
npm test           # vitest (frontend) + cargo test (backend)
npm run check      # svelte-check
```

## Build

```powershell
npm run build
```

The installer lands in `backend/target/release/bundle/`.

## Where data lives

Everything the app reads and writes lives in the app data folder, `%APPDATA%\dev.hieu.bluecodex\`, never in
the repo:

- `games\<id>\`: one folder per game with its Brief (`game.json`, `knowledge\*.json`). How to write one:
  `tools/brief/README.md`.

## Adding a game

Open the Library and click the **Add a game** card (the last one), then pick the game's folder. The folder
must contain `game.json` (and normally `knowledge\`), and its name is the game's id: lower-case letters,
digits, `-` or `_`. The app copies it into `games\<id>\`; if the folder is not a game folder or a game with
that id exists already, it says so in a sentence and changes nothing.

## Note

Personal use only. Game scripts, Briefs and translations are never committed or published.
