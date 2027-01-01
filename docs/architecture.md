# Blue Codex — Architecture

How the app is put together, at three zoom levels (C4 style): the system in
its world, the processes it runs, and the components inside each. Why it is
built this way is recorded in the [decision records](adr/README.md).

Status markers: **built** = in the code today; **planned** = decided, not
built yet. Phase 2 has three parts:

- the capture card shown in the app with subtitles (ADR-0022): built;
- OCR and lookup during play (ADR-0023, ADR-0027, ADR-0028, ADR-0036): built;
- a top-tier agent translating the script ahead of time through the app's
  agent server (ADR-0020, ADR-0021): planned. Until then the translations
  are a file in the game's folder (ADR-0027).

## 1. Context

Blue Codex is a personal Windows desktop app. It shows the Nintendo Switch
picture from a capture card and puts the Vietnamese translation of each
English line of dialogue or narration under it, like subtitles. The translations are written
**ahead of time** by a top-tier agent (Claude Code), from the game's script
and the game's **Brief** (the agent's notes on the cast, terms and story).
The app never translates the story itself (ADR-0020). For menus, skills and items the player
can drag over the text; a small model that runs beside the app in Ollama translates it
(ADR-0044).

```mermaid
flowchart LR
  user([Player at the PC])
  switch[[Nintendo Switch<br/>dock HDMI out]]
  card[[Capture card<br/>UGREEN 25854, USB]]
  app[Blue Codex<br/>desktop app]
  ollama[[Ollama, optional<br/>TranslateGemma 4B on this PC]]
  agent([Claude Code<br/>top-tier agent])

  switch -- HDMI --> card
  card -- "1080p60 picture + sound" --> app
  user -- "plays, reads subtitles,<br/>drags over other text" --> app
  app -- "text outside the script" --> ollama
  agent -- "writes the Brief (built, outside the app)" --> app
  agent -. "translates scene by scene through the agent server (planned)" .-> app
```

- **Inputs:** the game's script and its Brief (written by Claude, ADR-0019);
  the live capture feed.
- **Outside services:** none while playing; Ollama is on the same PC. When the Library opens, the app asks GitHub
  whether a newer version is out (ADR-0034). Writing the Brief and the
  translations happens in Claude Code sessions.
- **Never committed or published:** scripts, Briefs, translations
  (ADR-0009).

## 2. Containers (processes and stores)

**The backend is the app.** There is no separate backend server running
beside the UI. Windows starts `blue-codex-app.exe`, which is the compiled
Rust backend. Its Rust code runs first: it builds the shared state, then asks
Tauri to open a window. Everything else hangs off that one process:

- **The window is a webview owned by the app.** Tauri uses WebView2 (the Edge
  engine without the browser around it). The engine runs in
  `msedgewebview2.exe` helper processes, but they belong to the app and close
  with it. For Play the window also opens the capture card, as a browser
  opens a webcam (ADR-0022, ADR-0029). The window has **no system frame**
  (`decorations: false`, at least 960 × 600): the app draws its own title
  bar and window buttons (ADR-0025, "The window frame" below).
- **The frontend is files, not a server.** The built SvelteKit files
  (`frontend/build`) are packed into the `.exe` at build time, and the
  webview loads them from there: no web server and no port. Only in
  `npm run dev` does the webview load them from Vite on `localhost:1420`,
  for hot reload.
- **UI and Rust talk through Tauri's built-in message channel** (IPC), not
  HTTP: commands go UI → Rust and get a reply; events go Rust → UI
  (section 3, "Commands and events").
- **The agent server** (planned, ADR-0021) runs inside the app only while
  Hieu switches it on. It listens on localhost and needs a token. Claude Code
  reaches it through a relay, `blue-codex-app.exe --mcp`: the same program,
  started by Claude Code with no window, which only passes messages along.

```mermaid
flowchart TB
  subgraph app["blue-codex-app.exe — the Rust backend (one process)"]
    direction TB
    be["backend: crate blue-codex-app (Tauri layer)<br/>over crate blue-codex-core (all logic)"]
    srv["agent server · localhost + token<br/>planned, off by default"]
    subgraph win["Window: WebView2 (msedgewebview2.exe helpers, owned by the app)"]
      ui["frontend/build<br/>SvelteKit SPA · Svelte 5<br/>embedded in the .exe"]
    end
    be -- "opens and owns" --> win
    ui -- "commands (invoke): request → reply" --> be
    be -- "events (emit)" --> ui
    srv --> be
  end

  card[["Capture card"]]
  relay["blue-codex-app.exe --mcp<br/>relay, no window · planned"]
  cc(["Claude Code"])
  data[("App data dir<br/>%APPDATA%/dev.hieu.bluecodex<br/>games/&lt;id&gt;/")]

  ollama[["Ollama · 127.0.0.1:11434<br/>optional, not part of the app"]]

  card -- "getUserMedia (picture + sound)" --> win
  be -- "HTTP, one text at a time" --> ollama
  cc -- "MCP over stdio" --> relay
  relay -- "localhost" --> srv
  be -- "read; write covers, game text, logs, lookups.json<br/>(translation store: planned)" --> data
```

| Container | Tech | Status | Notes |
|---|---|---|---|
| Frontend | SvelteKit (adapter-static SPA), Svelte 5, TypeScript, Vite | built | Runs in the Tauri webview; no server of its own (ADR-0002, ADR-0011) |
| Backend | Rust, Tauri 2, serde | built | Owns the files; reads each game's Brief |
| Capture in the window | WebView2 `getUserMedia` | built | The capture card's picture and sound, subtitles drawn over it (ADR-0022, ADR-0029). The browser scales the picture; sharper WebGL scaling is not built |
| Ollama | TranslateGemma 4B | optional | A separate program that the player installs. Used only for text the player drags over (ADR-0044) |
| Agent server + relay | MCP, localhost + token; `--mcp` relay mode | planned | How Claude Code asks for batches and submits translations (ADR-0021) |
| App data | Plain files per game; SQLite planned with the agent server | built (partly) | `games/<id>/` with the Brief, `script/lines.jsonl`, `translations/sentences.jsonl`, `translations/speakers.json` and `translations/words.json`, and the looked-up texts in `lookups.json` (ADR-0016, ADR-0027, ADR-0041, ADR-0044) |

## 3. Components

Both sides are split into the same feature modules (ADR-0010). A feature
called `x` has its logic in `backend/crates/blue-codex-core/src/x`, its Tauri
commands in `backend/crates/blue-codex-app/src/commands/x.rs`, and its UI in
`frontend/src/lib/modules/x`. One exception: `lookup` has its UI in `modules/play`
(`Lens.svelte`, and its commands in `play/api.ts`). UI and backend talk only through those
commands and their events (ADR-0011).

### Backend (`backend/`, a Cargo workspace of two crates)

The backend is two Rust crates built together (ADR-0018). The compiler
enforces the split: the core crate has no Tauri dependency at all.

```mermaid
flowchart LR
  subgraph app["blue-codex-app — Tauri layer (the .exe)"]
    lib["lib.rs: run()"]
    state["state.rs: AppState"]
    cl["commands/library.rs"]
    cp["commands/play.rs"]
    ck["commands/lookup.rs"]
    cu["commands/update.rs"]
  end
  subgraph core["blue-codex-core — all logic, no Tauri"]
    library
    play
    lookup
    ocr
    play --> ocr
    play -- "checks words.json" --> lookup
    lookup --> ocr & library
  end
  lib --> state & cl & cp & ck & cu
  cl --> library
  cp --> play
  ck --> lookup
  state --> library & play & lookup
```

| Component | Crate | Status | Responsibility | Doc |
|---|---|---|---|---|
| `lib.rs`, `state.rs` | app | built | Tauri builder, window, `AppState`, `AppPaths`, command registration | [backend_guidelines](../backend/docs/backend_guidelines.md) |
| `commands/library.rs` | app | built | The Library's commands (thin) | [library](../backend/docs/modules/library.md) |
| `commands/play.rs` | app | built | Play's commands (thin), and the fake game with its faults in development builds | [play](../backend/docs/modules/play.md) |
| `commands/lookup.rs` | app | built | Translates a dragged area, cancels it, and says whether the model is ready (thin) | [lookup](../backend/docs/modules/lookup.md) |
| `library` | core | built | The games folder and each game's Brief (read-only): list games, read one Brief; plus each game's cover light map, the one thing this module writes besides the import (ADR-0016, ADR-0019, ADR-0024) | [library](../backend/docs/modules/library.md) |
| `setup/main.rs` | app | built | The setup program, a second binary built only for a release: runs Tauri's installer silently behind our window (ADR-0035) | [setup](../backend/docs/modules/setup.md) |
| `commands/update.rs` | app | built | Finds a newer version on GitHub and installs it, over Tauri's updater plugin (ADR-0034) | [update](../backend/docs/modules/update.md) |
| translation store | core | planned | Writing translations and missed lines, with the agent server; reading them is in `play` (ADR-0020, ADR-0027) | — |
| `agent` | core + app | planned | The agent server: batches with context, checks on submit, progress; the `--mcp` relay (ADR-0021) | — |
| `ocr` | core | built | Read the words in a whole picture; Windows OCR behind a swappable engine (ADR-0023, ADR-0028) | [ocr](../backend/docs/modules/ocr.md) |
| `lookup` | core | built | Text outside the script: the words of an area → texts → the game's own words, an earlier answer, or the small model in Ollama (ADR-0044) | [lookup](../backend/docs/modules/lookup.md) |
| `play` | core | built | Group the words into texts, tell dialogue (on a speech bubble) from narration (on the scene), follow them until a line is sure, find it in the whole script, return its Vietnamese or why there is none; restart the OCR when it fails (ADR-0027, ADR-0028, ADR-0036). Each sitting writes a log of what was read and shown (ADR-0033) | [play](../backend/docs/modules/play.md) |

### Frontend (`frontend/src/`)

| Component | Status | Responsibility | Doc |
|---|---|---|---|
| `routes/` | built | URLs only; each page mounts one module page | [frontend_guidelines](../frontend/docs/frontend_guidelines.md) |
| `lib/app/` | built | Shell: TopBar (the app's own title bar: brand, status slot, drag region, WindowControls for Minimise / Maximise-Restore / Close, ADR-0025), ThresholdOverlay (the one page transition: Bayer wipe, 225 ms cover + 225 ms uncover, off with reduced motion), fileDrop (cancels stray file drops so WebView2 never opens a file in place of the app) and layout | — |
| `lib/shared/` | built | `invoke`/`listen`, `errorText`, design tokens and `bc-*` classes (and the dithered scroll bar in `app.css`); `dither/` (the live Canvas 2D art engine, scenes, the night's measures and the poster-to-cover conversion, ADR-0024); `ui/` (`PageShell`, `LogoMark`, `pointers` for the app's own mouse, `easedWheel` for the eased mouse wheel) | [styling](../frontend/docs/styling_guidelines.md), [dithering](../frontend/docs/dithering_guidelines.md) |
| `lib/modules/library` | built | Library (`/`): one full-window picture of the chosen game (its cover in a night of stars, title, counts, Open) over a row of small covers with **+** (folder picker → `import_game`), ADR-0042; a game's page (`/games/<id>`): the wide cover, Play, and the Brief in four tabs (People, Words, Story, Notes) with search, later story covered; the cover editor (poster → dithered light map; with the import, one of the two things the UI writes) | [library](../frontend/docs/modules/library.md) |
| `lib/modules/play` | built | `PlayEntry` on a game's page (the Play button, whether the Vietnamese is ready, which card; asks only what it cannot know, ADR-0030), then `/play/<id>`: `Stage` (the card's picture and sound, subtitles over it, one message when something is wrong; settings for card, sound, volume and the hero's name, and the translation model, beside the game, ADR-0032). Opens and recovers the card, copies the picture to the reader about 4 times a second. `Lens`: drag over text in the picture to read it in Vietnamese (ADR-0044). The fake game (`/dev/fake-game`, development only) plays 29 checks on the real stage | [play](../frontend/docs/modules/play.md) |
| `lib/modules/setup` | built | The setup program's one screen (`/setup`): the codex opens while the app is installed (ADR-0035) | [setup](../frontend/docs/modules/setup.md) |
| `lib/modules/update` | built | `UpdateComet` on the Library: the newer version on a gold comet with Update and Later; the download runs for the whole app, installing waits for the Library (ADR-0034, ADR-0043) | [update](../frontend/docs/modules/update.md) |

### Commands and events (the contract between the two sides)

The UI never touches files directly. It does everything through two kinds of
message over Tauri's IPC channel (ADR-0011):

| | Command | Event |
|---|---|---|
| Direction | UI → Rust, with one reply | Rust → UI, no reply |
| UI side | `await invoke('name', args)` | `listen('name', handler)` |
| Rust side | a `#[tauri::command]` fn | `app.emit("name", payload)` |
| Used for | actions and queries: list, read, save, start | progress, "finished", status changes |

**A command is a Rust function the UI calls like an async function.** Each
command has three pieces:

1. **The Rust function**, in `backend/crates/blue-codex-app/src/commands/<feature>.rs`.
   It reads the shared `AppState`, calls the logic in `blue-codex-core`, and
   returns its result (or `Result<T, String>` when it can fail).
2. **Its registration**, one line in `generate_handler![…]` in
   `backend/crates/blue-codex-app/src/lib.rs`. An unregistered command does
   not exist for the UI.
3. **A typed wrapper** in `frontend/src/lib/modules/<feature>/api.ts`, such
   as `getBrief(id)`, which calls `invoke('get_brief', { id })`. Components
   only call the wrapper.

Besides the app's own commands, the UI calls a few of Tauri's built-in ones
(the folder picker, the window buttons). Each needs a permission in
`backend/crates/blue-codex-app/capabilities/default.json`, which applies to
the `main` window: `core:default` (Tauri's default set, which already allows
read-only calls such as `isMaximized`, listening for events such as
`onResized`, and the double click that maximises from a drag region),
`dialog:allow-open` (the folder picker, from `tauri-plugin-dialog`
registered in `lib.rs`, ADR-0026), and for the title bar the window
actions `core:default` leaves out: `core:window:allow-minimize`,
`-toggle-maximize`, `-close` and `-start-dragging` (the drag region). A call
without its permission is rejected at run time; the file is checked when
the app crate builds.

Arguments and results cross as JSON. `Ok(value)` resolves the promise with
`value`; `Err("message")` rejects it, and the UI shows the message as is with
`errorText(e)`. Tauri maps argument names from camelCase in the UI to
snake_case in Rust. Payload fields stay snake_case on both sides.

```mermaid
sequenceDiagram
  participant P as GamePage.svelte
  participant A as library/api.ts
  participant C as get_brief (app: commands/library.rs)
  participant G as core: library::GameLibrary
  P->>A: getBrief("fft")
  A->>C: invoke("get_brief", { id })
  C->>G: brief(id)
  alt the game's files read
    G-->>C: Ok(Brief)
    C-->>P: promise resolves → render People, Words, Story
  else missing or broken
    G-->>C: Err("… is not valid: …")
    C-->>P: promise rejects → the sentence is shown on the page
  end
```

**An event is Rust telling the UI that something happened.** No built
command uses events yet; `download_update` reports its progress through a channel that
belongs to that one call. Phase 2 will: the agent server reports each batch to
the game page, and Play sends each subtitle with its timings to the window.

**All commands today:**

| Module | Command | Returns | What it does |
|---|---|---|---|
| library | `list_games` | `GameList` | The games folder path and each game with its Brief's counts (or the error reading it) |
| library | `get_brief` | `Brief` | One game's card, cast, glossary and story, plus the cover's settings (or none) |
| library | `get_cover` | `number[]` (76,800 bytes) | A game's cover light map, 240×320, one byte per pixel |
| library | `set_cover` | nothing | Validates and stores a cover light map and its settings (atomic) |
| library | `remove_cover` | nothing | Deletes a game's cover; fine when there is none |
| play | `check_play` | `PlayCheck` | Before playing: how many sentences are translated, and what is wrong with the text or with reading English, if anything |
| play | `open_play` | number | Opens a session on a game's text, with the player's name for the hero; returns the session's number |
| play | `update_game_text` | `PlayCheck` | Takes `source`, a folder; checks its script, translations and word list, then puts them in place and keeps the old ones as the previous copy |
| play | `read_picture` | `Reading` | Takes grey bytes as the raw body and the size and session number in the headers `width`, `height` and `session`; returns the subtitles and marks to show now, what was heard (each text and what became of it), the OCR time, restarts, and a problem sentence |
| play | `close_play` | nothing | Ends the session with that number; a late close never ends a newer one |
| lookup | `translate_area` | `Answer` | Takes a grey cut-out as the raw body and, in headers, its `width` and `height`, the area in it (`left`, `top`, `right`, `bottom`) and the `game`; returns each text with its English, Vietnamese and place, and a problem sentence. A newer call ends it |
| lookup | `cancel_lookup` | nothing | Ends the running translation |
| lookup | `translation_model` | `ModelState` | The model's name for the player, and why it cannot translate now (or nothing); does not load it |
| play | `open_fake_game` | `{ session, lines }` | Development builds only: opens a session on invented lines, with one `fault` if asked |
| setup | `install`, `open_app` | nothing | Only in the setup program: install the app; start it and end the setup |
| update | `check_update` | `NewVersion` or null | Asks GitHub for a newer version and its notes; always null in development builds |
| update | `download_update` | nothing | Downloads the version found by the last check and checks its signature; whole percents go through the channel `progress` |
| update | `install_update` | only on failure | Starts the installer of what was downloaded, which closes the app |
| library | `import_game` | `string` (the new game id) | Takes `source`, a folder path; copies it into `games/<id>` (temp folder, then rename), off the main thread (async); an error sentence otherwise |

### The window frame

The window has no system frame (ADR-0025). The layout (`routes/+layout.svelte`)
is a column the height of the window: the `TopBar` row (44 px,
`--titlebar-h`, the same `--night-100` surface as the page, no line under
it), then the `.content` box, the only thing that scrolls (`html` and `body`
never do). The page transition overlay covers only the content box, so the
bar stays still while pages change.

```mermaid
flowchart TB
  subgraph win["Tauri window (decorations: false)"]
    subgraph bar["TopBar · data-tauri-drag-region"]
      direction LR
      brand["LogoMark + Blue Codex"] --- drag["spacer (drag)"] --- status["status"] --- ctl["WindowControls"]
    end
    content[".content · overflow-y: auto<br/>dithered scroll bar, easeWheel"]
    overlay["ThresholdOverlay · from --titlebar-h down"]
  end
  ctl -- "minimize / toggleMaximize / close" --> api["@tauri-apps/api/window"]
  drag -- "start dragging, double click maximises" --> api
  api -- "core:window:* permissions" --> rust["Tauri (Rust)"]
```

## 4. Key flows

**Brief (built, outside the app).** Claude reads a game's whole script and
writes its Brief (Cast with forms of address, Glossary, Story) as JSON files
under `data/games/<id>/` (ADR-0019); Hieu may correct them. Put into the
app data folder (`games/<id>/`) with the Library's **+** (next flow), the
Brief is shown read-only; the app never changes it: Library → the game's page (`list_games`, `get_brief`). The
format is in `tools/brief/README.md`.

**Add a game (built, ADR-0026).** The **+** after the Library's covers opens the system
folder picker (Tauri's dialog plugin, permission `dialog:allow-open`). Only
the chosen path goes to Rust: `import_game` copies the folder into a hidden
`games/.import-<id>` and renames it to `games/<id>`, so a failed copy never
leaves a half game. The command is async, so a slow copy does not freeze the
window. A folder with a bad name, without `game.json`, whose id already
exists, or that holds the library's own games folder (the copy would recurse
into itself) is refused with a sentence; the UI shows it as is and
reloads the list and shows the new game on success.

```mermaid
sequenceDiagram
  participant U as Library page
  participant D as Dialog plugin
  participant C as import_game
  participant F as games/ folder
  U->>D: open (directory)
  D-->>U: path or cancel
  U->>C: invoke import_game { source }
  C->>C: id valid? game.json there? id free?<br/>games folder outside the source?
  C->>F: copy into .import-id, then rename to id
  C-->>U: new id, or an error sentence
  U->>U: reload list_games
```

**Cover (built).** On a game's page, under Notes, Set cover opens the cover editor: Hieu
drops a poster, crops it to 3:4 and tunes the look with a live dithered
preview. The conversion runs in the frontend (`shared/dither/convert.ts`);
only the 240×320 light map and its settings go to Rust, on Save
(`set_cover`). The poster itself is never stored. The Library and the game's
page fetch the map (`get_cover`) and dither it live (`shared/dither/lightmap.ts`),
with a lantern on the game's page; details in the
[library module doc](../frontend/docs/modules/library.md#covers).

**Translate ahead (planned, ADR-0020, ADR-0021).** Hieu opens the game page
and switches the agent server on, then runs a Claude Code session:

1. Claude Code asks for the next batch: one scene, or the queued missed lines.
2. The app sends the lines with exactly the context they need: the rules, the
   speakers' forms of address, the terms in those lines, the story so far,
   and the last translated lines.
3. Claude Code submits the translations.
4. The app checks them: every line exactly once, no English left, terms
   exact, forms of address right.
5. The app saves the batch, or returns the errors to fix.
6. When a chapter is complete, a fresh agent reviews it against the Brief.

The game page shows each batch as it lands.

```mermaid
sequenceDiagram
  participant CC as Claude Code
  participant R as relay (--mcp)
  participant S as app: agent server
  participant T as translation store
  CC->>R: next_batch(game)
  R->>S: forward
  S->>T: next untranslated scene (or missed lines)
  S-->>CC: lines + their context
  CC->>R: submit_batch(game, lines)
  R->>S: forward
  S->>S: check every line, terms, forms of address
  alt passes
    S->>T: save
    S-->>CC: saved, progress
  else fails
    S-->>CC: errors to fix
  end
```

**Play (built; ADR-0022, ADR-0023, ADR-0027, ADR-0028, ADR-0029, ADR-0036).**

1. The game's page checks the game's text (`check_play`) and finds the card. Play
   goes straight to `/play/<id>` and shows the card's picture and sound, scaled for the monitor, and opens a
   reading session (`open_play`). Without one the game still plays. The settings beside
   the game change the card or the sound at once; another hero's name opens a new session.
2. About four times a second it copies the whole picture as grey bytes and sends
   it to Rust. It sends the next one only after the answer.
3. Windows OCR reads the words, and rows that belong together become one text. A text on
   the bright paper of a speech bubble is dialogue and has a speaker. One on the scene is
   narration if the script has it as such; otherwise it is a menu and gets nothing,
   unless it is surely a line of the script (12 letters or more).
4. Dialogue is finished when its text is the same in two reads. Narration often stands on
   a moving picture, so there two reads only have to agree on the sentence (ADR-0036).
5. The text is matched against the whole script, sentence by sentence, and
   the stored Vietnamese comes back as a subtitle (ADR-0027).

The same way in plain words, step by step: [ocr](../backend/docs/modules/ocr.md#from-the-games-picture-to-the-subtitle).

A finished line with no Vietnamese gets a small mark after one second; the
English is still in the picture. Narration gets no mark. A line that is not in the script gets nothing. The log
of the sitting has both (ADR-0033).
Expected: a quarter to half a second from the line finishing to the subtitle,
plus the reading time.

```mermaid
flowchart LR
  card[[capture card]] -- "picture, sound" --> win["window: Stage"]
  win -- "lost, frozen or asleep:<br/>open again" --> card
  win -- "whole grey picture,<br/>one at a time" --> ocr["ocr: Windows OCR"]
  ocr --> read{"play: on a<br/>speech bubble?"}
  read -- "yes: dialogue" --> same["same text in 2 reads"]
  read -- no --> agree["narration: 2 reads agree<br/>on the sentence"]
  same --> match["play: search the whole script"]
  agree --> match
  match -- found --> sub["subtitle: stored Vietnamese"]
  match -- "not found" --> miss["nothing shown,<br/>only in the log"]
  sub --> win
  miss --> win
```

**Translate an area (built, ADR-0044).** The player drags over text that is not part of the
story. The window holds the picture, cuts out the area and sends it once. Nothing of this runs
unless asked for, and the game and its subtitles go on underneath.

```mermaid
flowchart LR
  drag["window: Lens<br/>drag over the held picture"] -- "grey cut-out" --> ocr["ocr: Windows OCR"]
  ocr --> rows["lookup: words → texts"]
  rows --> known{"the game's own word,<br/>or answered before?"}
  known -- yes --> show["window: Vietnamese beside,<br/>under or above the area"]
  known -- no --> ollama[["Ollama:<br/>TranslateGemma 4B"]]
  ollama -- "kept in lookups.json" --> show
```

## 5. Where data lives

| Data | Location | In git? |
|---|---|---|
| The card, volume and hero names; the game the Library showed last; per game the cover's band and open chapters | the window's local storage | no |
| Code, docs | repo | yes |
| The installers and `latest.json` | GitHub Releases, made from a tag ([how](../tools/release/README.md)) | no (built) |
| Games, their Briefs and covers (`games/<id>/`, cover in `cover.bin` + `cover.json`), their script and translations by sentence, word list and looked-up texts; Play's logs (`logs/`, the newest 10) | `%APPDATA%\dev.hieu.bluecodex\` | no |
| A game's Brief, working copy (cast, glossary, story), its script and its translations | `data/games/<game>/`, `data/source/` | no (gitignored) |
| Specs, plans, handoff, proposal slides | `docs/superpowers/` | no (local only) |

Programs started from inside the Claude app write to a private copy of
`%APPDATA%`, which Blue Codex cannot see. That is why only the app itself
will write the translation store (ADR-0021). The Library's **+** writes into
the app's own data folder, so no PowerShell step is needed (an app started
from the Claude terminal still sees only that redirected copy). The dev-only icon writer (ADR-0026) is the one
other thing that writes outside the app data folder: it writes icon files into
the repo, under `vite dev` only.
