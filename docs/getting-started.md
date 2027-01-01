# Getting started

How to run Blue Codex from the source, add a game and play it. What the app
is for is in the [README](../README.md); how it works is in
[architecture.md](architecture.md).

## What you need

- Windows 11
- Rust stable with the MSVC toolchain (`rustup default stable-x86_64-pc-windows-msvc`)
- Visual Studio 2022 Build Tools with the "Desktop development with C++" workload
- Node.js 24
- To play: a Nintendo Switch in its dock and an HDMI capture card on USB
- To translate menus and descriptions: [Ollama](https://ollama.com) (optional, see [below](#translate-menus-and-descriptions))

## Run it

```powershell
npm install
npm run dev        # Vite and the Rust app
```

No Switch at hand? `npm run fake-game` opens the app on a small invented game
that plays by itself ([Play](../frontend/docs/modules/play.md)).

## Add a game

Open the Library and click the **+** after the small covers, then pick
the game's folder. The folder must contain `game.json` (and normally
`knowledge\`), and its name is the game's id: lower-case letters, digits, `-`
or `_`. The app copies it into its own data folder. If the folder is not a
game folder, or a game with that id exists already, it says so in a sentence
and changes nothing.

## Play

In the Library, choose the game by its small cover (or with Left and Right), press
**Open**, then press **Play**. The line beside the button says
whether the Vietnamese is there and which capture card is used. It asks for the card
only when it cannot tell, and once for the name you gave the hero. **Leave** goes back
to the game, and the door on the game's page (or the name Blue Codex in the title bar) goes to the Library.

How to write a Brief: [tools/brief](../tools/brief/README.md). How to prepare
the script and its translations for Play:
[tools/script](../tools/script/README.md).

## Translate menus and descriptions

The subtitles cover the story. For anything else on the screen (a skill, an item, a help text),
hold the left mouse button and drag over it: the picture is held, and the Vietnamese appears
next to the text. A click or Esc goes back to the game.

A small model on your PC does this. It needs [Ollama](https://ollama.com) and, once, this
download (3.3 GB):

```powershell
ollama pull translategemma:4b
```

A graphics card with 4 GB of free memory makes it quick. The very first text after the
download can take more than a minute. Later, the first one after a pause takes a few seconds,
until the model is loaded again. The settings in Play
show the model and whether it is ready. Without Ollama, everything else works as before
([why](adr/0044-a-small-model-for-text-outside-the-script.md)).

## Test and build

```powershell
npm test           # vitest (frontend) and cargo test (backend)
npm run check      # svelte-check
npm run build      # the installer, in backend/target/release/bundle/
```

GitHub runs the same checks on every push to `main`. A version tag becomes a release that the
installed app offers as an update: [making a release](../tools/release/README.md).

## Where things are

```
frontend/   the screens: SvelteKit, one folder per feature
backend/    the Rust workspace: blue-codex-core (logic), blue-codex-app (Tauri)
tools/      release/ (making a version), dither/ (images), brief/ and script/ (a game's files), readme/ (the README's film and art)
docs/       architecture.md, adr/ (decision records), media/ (the README's film and art)
.claude/    the agent guide (CLAUDE.md) and project skills
```

`frontend/` and `backend/` each have a `docs/` folder: start with its
guideline, then the doc of the feature you are changing.

Everything the app reads and writes is in `%APPDATA%\dev.hieu.bluecodex\`,
never in the repo: `games\<id>\` holds a game's Brief (`game.json`,
`knowledge\*.json`), cover, script and translations.
