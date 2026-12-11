# Library — the user's games and their Briefs (backend)

## Overview

Lists the games in the app data folder and reads one game's **Brief**: the
game card, the Cast (who's who and their Vietnamese forms of address), the
Glossary (fixed renderings) and the Story (scenes in play order). The Brief
is written outside the app for now (ADR-0019); this module only reads it.
The UI is `frontend/src/lib/modules/library` (the Library page and the Brief
page).

A game is a folder `games/<id>/` under `%APPDATA%\dev.hieu.bluecodex\`
(ADR-0016). Its id is the folder name: lower-case letters, digits, `-`, `_`.

```
games/<id>/
├─ game.json                 title, card, register, created, source_document, brief_by
└─ knowledge/
   ├─ characters.json        { characters: [ { name, aliases, description, arc[], addresses[] } ] }
   ├─ terms.json             { terms: [ { en, vi, kind?, note? } ] }
   ├─ summaries.json         { chapters: [ { id, title, story_so_far, scenes[ {id, title, summary} ] } ] }
   └─ examples.json          optional style examples { examples: [ { en, vi, note? } ] }
```

`examples.json` is optional style examples written with the Brief. The
library does not read it, so the Brief page does not show it.

The file format in full, and how scene ids make forms of address change over
the story, is in `tools/brief/README.md`.

```mermaid
sequenceDiagram
  participant L as LibraryPage.svelte
  participant B as BriefPage.svelte
  participant C as app: commands/library.rs
  participant G as core: library::GameLibrary
  participant F as %APPDATA%/…/games/
  L->>C: invoke("list_games")
  C->>G: list()
  G->>F: each folder with game.json → read its Brief, count
  G-->>C: GameSummary[] (by title; broken ones carry error)
  C-->>L: { dir, games }
  L->>B: user clicks Open Brief → /games/<id>
  B->>C: invoke("get_brief", { id })
  C->>G: brief(id)
  G->>F: game.json + knowledge/*.json
  G-->>B: Brief { game, characters, terms, chapters } or an error sentence
```

## Structure

```
blue-codex-core/src/library/         (logic, no Tauri)
├─ mod.rs        games_dir(app_data_dir), is_game_id, GameLibrary { list, brief }
└─ brief.rs      the file shapes: GameInfo, Character, ArcNote, Address, Term,
                 Chapter, Scene, Brief, GameSummary (serde, unknown keys ignored)

blue-codex-app/src/commands/library.rs   (Tauri layer)
                 list_games → GameList { dir, games }, get_brief(id) → Brief
```

## Notes

- **Read-only.** Editing the Vietnamese choices from the app is the next step;
  until then Hieu edits the JSON files and reopens the page.
- **Missing vs broken.** A missing knowledge file is an empty part (a game can
  exist before its Brief). A file that does not parse is an error naming the
  file; in the list such a game still shows, with its error, instead of
  vanishing.
- **Tolerant format.** Optional fields may be left out and extra keys (such as
  `_about`) are ignored, so a hand-written or model-written Brief loads.
- **Getting a Brief in.** The app reads only the app data folder. Copy
  `data\games\<id>` there from a PowerShell opened from the Start menu (a
  shell inside the Claude app writes into its own redirected AppData).
- Tests build their own game folders in a temp dir; no personal data.
