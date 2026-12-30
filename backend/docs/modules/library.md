# Library — the user's games and their Briefs (backend)

## Overview

Lists the games in the app data folder and reads one game's **Brief**: the
game card, the Cast (who's who and their Vietnamese forms of address), the
Glossary (fixed renderings) and the Story (scenes in play order). The Brief
is written outside the app for now (ADR-0019); this module only reads it.
The one thing the app writes here is a game's cover (see "The cover").
The UI is `frontend/src/lib/modules/library` (the Library page and the Brief
page).

A game is a folder `games/<id>/` under `%APPDATA%\dev.hieu.bluecodex\`
(ADR-0016). Its id is the folder name: lower-case letters, digits, `-`, `_`.

```
games/<id>/
├─ game.json                 title, card, register, created, source_document, hero_name, brief_by, opening_line
├─ knowledge/
│  ├─ characters.json        { characters: [ { name, aliases, description, arc[], addresses[] } ] }
│  ├─ terms.json             { terms: [ { en, vi, kind?, note? } ] }
│  ├─ summaries.json         { chapters: [ { id, title, story_so_far, scenes[ {id, title, summary} ] } ] }
│  └─ examples.json          optional style examples { examples: [ { en, vi, note? } ] }
├─ cover.bin                 optional, written by the app: the cover light map, 240×320 bytes, row by row
└─ cover.json                optional, written by the app: the settings it was made with (CoverSettings)
```

`examples.json` is optional style examples written with the Brief. The
library does not read it, so the game's page does not show it.

The file format in full, and how scene ids make forms of address change over
the story, is in `tools/brief/README.md`.

```mermaid
sequenceDiagram
  participant L as LibraryPage.svelte
  participant B as GamePage.svelte
  participant C as app: commands/library.rs
  participant G as core: library::GameLibrary
  participant F as %APPDATA%/…/games/
  L->>C: invoke("list_games")
  C->>G: list()
  G->>F: each folder with game.json → read its Brief, count
  G-->>C: GameSummary[] (by title; broken ones carry error)
  C->>G: opening_line()
  C-->>L: { dir, games, opening }
  L->>B: user clicks Open Brief → /games/<id>
  B->>C: invoke("get_brief", { id })
  C->>G: brief(id)
  G->>F: game.json + knowledge/*.json + cover.json (settings, if valid)
  G-->>B: Brief { game, characters, terms, chapters, cover } or an error sentence
```

## The line on the opening pages

The Library's book opens with one line of a game, in English and Vietnamese
([plan](../../../docs/library-book/plan.md), "The line on the opening"; so far only `/dev/book` shows it). `game.json` names the
sentence with `"opening_line": "<sentence id>"`; `opening.rs` finds its `en` and `vi` in the game's
`translations/sentences.jsonl`. `list_games` returns it as `opening: { title, en, vi }`, or `null`.

```mermaid
flowchart LR
  A["all games with an opening_line"] --> B["oldest created first,<br/>then by title,<br/>no day last"]
  B --> C{"sentence there,<br/>with both languages?"}
  C -->|yes| D["title, en, vi"]
  C -->|no| E["next game"]
  E --> C
  E -->|none left| F["null: the pages stay blank"]
```

It is read apart from the Brief: a wrong `opening_line` never makes the game unreadable, and is no error
in the app. The hero's name is the script's own, not one that the player chose.

## The cover

A game may have a cover: a 240×320 light map (76,800 bytes) that the frontend
dithers into the cover card and Brief header. The frontend makes the map; the
backend only checks and stores it (`cover.rs`). `cover.json` holds the
settings so the editor can reopen the cover as it was left:

| Field | Allowed |
|---|---|
| `version` | `1` |
| `pixel` | `"fine"` or `"bold"` |
| `gold` | 0 to 0.2 |
| `brightness` | -0.5 to 0.5 |
| `contrast` | 0.5 to 2.5 |
| `detail` | 0 to 2 |

`set_cover` refuses a map of the wrong size or settings out of range with a
sentence, and writes nothing. It writes `cover.bin.tmp` and `cover.json.tmp`,
then renames each over the old file. Each file is therefore never half-written,
but the two renames are not one atomic step: a crash between them can pair a
new map with the old settings (the cover then draws with the wrong gold or
pixel size until it is set again), or, for a first cover, leave a map with no
settings, which reads as no cover. A failed write removes the temp files and
changes nothing.
`list()` and `brief()` fill `cover` with the settings only when both files are
there, the JSON is valid and `cover.bin` is exactly 76,800 bytes; otherwise
`cover` is `null` and the game still lists normally.

```mermaid
sequenceDiagram
  participant U as frontend (library api.ts)
  participant C as app: commands/library.rs
  participant G as core: GameLibrary
  participant F as game folder
  U->>C: invoke("set_cover", { id, data, settings })
  C->>G: set_cover(id, data, settings)
  G->>G: check id, size 76800, settings ranges
  G->>F: write cover.bin.tmp, cover.json.tmp
  G->>F: rename both over cover.bin, cover.json
  G-->>U: Ok, or an error sentence (nothing written)
  Note over U,F: on load
  U->>C: invoke("list_games" / "get_brief") → cover settings or null
  U->>C: invoke("get_cover", { id }) when cover is not null
  C->>G: get_cover(id)
  G->>F: read cover.bin
  G-->>U: 76,800 bytes
```

## Importing a game

The Library's "Add a game" card lets the user pick a folder holding a game
(`game.json` plus `knowledge/`). The frontend opens the system folder picker
(`pickGameFolder()` in `library/api.ts`, from `@tauri-apps/plugin-dialog`;
the capability `dialog:allow-open` allows it) and passes the chosen path to
`importGame(path)`, which calls the `import_game` command. The command is
async (`#[tauri::command(async)]`), so the copy runs off the main thread and
a slow copy does not freeze the window. The logic is
`GameLibrary::import` in `import.rs`. It checks, in order, and stops at the
first failure with a sentence the UI shows as is:

| Check | Sentence |
|---|---|
| Folder name is a game id (`is_game_id`) | `The folder name "<name>" can't be a game id. Rename the folder to lower-case letters, digits, - or _ (up to 64).` |
| `game.json` is a file in the folder | `That folder has no game.json, so it is not a game folder.` |
| `games/<id>` does not exist yet | `A game called "<id>" is already in your library.` |
| The games folder is not inside the source folder (both canonicalised, so `..` and links are resolved; otherwise the copy would recurse into its own output) | `That folder holds your library's own games folder, so it can't be copied in. Pick the game's own folder.` |
| Copy succeeds | `Could not copy the game: <reason>` |

The game id is the source folder's name. The copy goes into
`games/.import-<id>` (symlinks are skipped) and is then renamed to
`games/<id>`, so the library never holds a half-copied game; on any error the
temp folder is removed. `list()` ignores `.import-*` because a dot is not a
valid game id character. An existing game is never overwritten.

```mermaid
sequenceDiagram
  participant A as Add a game card (library api.ts)
  participant D as system folder dialog
  participant C as app: import_game
  participant G as core: GameLibrary::import
  participant F as games/
  A->>D: pickGameFolder()
  D-->>A: path (or null: cancelled, stop)
  A->>C: invoke("import_game", { source })
  C->>G: import(source)
  G->>G: check name, game.json, id not taken,<br/>games folder not inside the source
  G->>F: copy into .import-<id>
  G->>F: rename to <id> (on error: remove .import-<id>)
  G-->>A: new game id, or an error sentence
```

## Structure

```
blue-codex-core/src/library/         (logic, no Tauri)
├─ mod.rs        games_dir(app_data_dir), is_game_id, GameLibrary { list, brief }
├─ import.rs     GameLibrary { import }: checks, copy to .import-<id>, rename
├─ opening.rs   OpeningLine, GameLibrary { opening_line }
├─ cover.rs      CoverSettings, COVER_W/COVER_H, GameLibrary { cover_settings,
│                get_cover, set_cover, remove_cover }: validation + atomic files
└─ brief.rs      the file shapes: GameInfo, Character, ArcNote, Address, Term,
                 Chapter, Scene, Brief, GameSummary (serde, unknown keys ignored;
                 Brief and GameSummary carry `cover`)

blue-codex-app/src/commands/library.rs   (Tauri layer)
                 list_games → GameList { dir, games, opening }, get_brief(id) → Brief,
                 get_cover(id) → bytes, set_cover(id, data, settings),
                 remove_cover(id), import_game(source) → new game id
```

## Notes

- **The Brief is read-only; the cover is not.** Editing the Vietnamese
  choices from the app is the next step; until then Hieu edits the JSON files
  and reopens the page. Only the app writes a cover (through `set_cover`), never
  a script, because of the AppData trap below.
- **Missing vs broken.** A missing knowledge file is an empty part (a game can
  exist before its Brief). A file that does not parse is an error naming the
  file; in the list such a game still shows, with its error, instead of
  vanishing.
- **Tolerant format.** Optional fields may be left out and extra keys (such as
  `_about`) are ignored, so a hand-written or model-written Brief loads.
- **Getting a Brief in.** The app reads only the app data folder. The
  "Add a game" card imports a folder into it (see "Importing a game");
  by hand, copy `data\games\<id>` there from a PowerShell opened from the Start menu (a
  shell inside the Claude app writes into its own redirected AppData).
- Tests build their own game folders in a temp dir; no personal data.
