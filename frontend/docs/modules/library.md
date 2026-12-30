# Library and a game's page (frontend)

## Overview

**Library** (`/`) is one full-window picture
([ADR-0042](../../../docs/adr/0042-the-library-shows-one-game.md)): the chosen game's dithered
cover on the right dissolves into a night sky with stars on the left, where its title, its counts
and one gold button **Open** stand. Small covers along the bottom choose the game. It never
scrolls, from a 960×600 window to 3840×2160. A newer version of the app comes over it as a
[comet](update.md).

```mermaid
flowchart TB
  route["routes/+page.svelte"] -- "notice: the comet" --> LP["LibraryPage<br/>the list, the chosen game"]
  LP --> SKY["DitherCanvas<br/>widgets/night.ts: stars + cover"]
  LP --> W["title, counts,<br/>OpenButton"]
  LP --> ROW["GameRow<br/>SmallCover per game, +"]
  LP <--> S[("settings.ts<br/>game chosen last")]
  LP --> C["useCover<br/>the chosen game's light map"]
  C --> SKY
  ROW -- "onchoose, onadded" --> LP
  SKY -. "quiet boxes: no star behind words" .- W
```

### The page

- **Which game:** the one chosen last (`loadGame`, key `blue-codex.library.game`), else the
  first. Clicking a small cover, Left or Right (no further than the ends, not with a modifier,
  not while a dialog is open) and adding a game choose and save it.
- **The words:** the title (split like the game page's, at its first ": " or " - "), then
  "N people, N words" (or "No Brief yet"), then Open, a link to `/games/<id>` named
  "Open <title>". A game that cannot be read shows "Cannot read" and the reason in `--warn` in
  place of the counts; Open stays. The title is at most two lines, everything else one, cut with
  an ellipsis and whole in its `title` attribute. The title is a polite live region.
- **Where they stand:** from 6.5 % to 42.5 % of the width. The block of words and Open lies
  between 30 % of the height plus 24 px and the row's top, a quarter of the room that is left
  above it. The Open link is put on whole cells, so its dots line up with the sky's
  (`placeWords`).
- **Sizes:** a window under 1700 px wide, or a page under 900 px high, takes the small ones
  (title 40, subtitle 22, covers 60×80); else 72, 40 and 120×160.
- **No games:** "No games yet" over the stars and only the **+**. **The list cannot be loaded:**
  the reason alone over the stars (`role="alert"`). A failed reload or a refused game keeps the
  page and says why under the row.
- **Keyboard:** Tab reaches the comet, Update, Later, Open, the covers and **+**; the focus
  outline is gold.

### The night (`widgets/night.ts`)

`nightStage(width, height, scaling)` (in `shared/dither`) gives the cell (a whole number of
device pixels, so about 278 to 425 rows), the grid, the first cell of the picture and the comet's
head. The comet uses the same, so both layers line up.

- `makeNight(stage, quiet)` works out what depends only on the window: stars (few at the far
  left, thicker towards the picture), how much of the cover each cell shows, where it dissolves
  into dots, and where its gold may stay gold. No star stands in a `quiet` box.
- `nightScene(night, showing)` reads the covers onto it once. Each frame is then little more
  than a look into arrays. It draws the stars' twinkle, a gloss that crosses the picture every
  14 s, and the change from one cover to the next in 0.7 s, block by block through the Bayer
  pattern. Under reduced motion it stands still and changes at once.
- **Quiet boxes:** everything marked `data-quiet` (the words, the row, the row's reason, the
  comet's words) is measured with 9 cells around it. LibraryPage measures again when the page,
  the words or the row change size (`ResizeObserver`), and when the comet or the row change
  their content (`MutationObserver`).
- **The picture** changes only when the chosen game's `useCover` is no longer `pending`; until
  then the old one stays, while the title changes at once. A game without a cover shows the crest
  without gold (`sceneLight`).

### Open and the row

- `widgets/OpenButton.svelte` + `openButton.ts`: the link drawn as a gold plate with "Open" in
  night dots. A gold edge of dots comes up while it is pointed at or has the keyboard, and it goes
  down while pressed.
- `widgets/GameRow.svelte`: a `SmallCover` per game (without gold; the chosen one bright, with a
  gold line under it) in a box of 39 % of the window's width that scrolls sideways, by the wheel
  too, without a scroll bar; the chosen one is brought into view, and takes the focus if a cover
  had it. **+** (Add a game) stands
  outside it. It opens the folder picker (`pickGameFolder`), imports (`importGame`) and hands the
  new id to the page, which reloads the list and shows the new game. A refusal shows its sentence
  under the row (for example 'A game called "reef" is already in your library.'). The copy itself
  is in the [backend doc](../../../backend/docs/modules/library.md#importing-a-game).

## A game's page (`/games/<id>`)

`GamePage` shows one game: its cover, Play, and what Claude wrote about it
(the Brief, read-only, ADR-0019). Everything uses one font in three sizes
(ADR-0031).

```mermaid
flowchart TB
  route["routes/games/[id]<br/>puts the two together"] -- "id" --> GP["GamePage<br/>brief, Find, tab"]
  route -- "play snippet" --> PE["PlayEntry (Play module)<br/>button, Vietnamese?, card"]
  PE --> GP
  GP --> WC["WideCover<br/>drag up and down"]
  GP --> T{"tab"}
  T -- People --> CS["CastSky + Person"]
  T -- Words --> W["Words"]
  T -- Story --> ST["Story<br/>ChapterMark per chapter"]
  T -- Notes --> N["how to translate, cover,<br/>update the game's text"]
  GP <--> V[("settings.ts<br/>cover band, open chapters")]
```

- **The wide cover** (`WideCover`): the game's cover across the whole window,
  dissolving into the night under the title. A tall poster does not fit, so a band of
  it shows; drag the picture up or down (or focus it and use the arrow keys) to
  choose which. A game without a cover shows the crest without gold.
- **The door** at the top left of the cover leads back to the
  Library (`DitherButton`). Pointed at, it opens and says "Leave", as in Play. It is there too while the game loads or cannot be opened.
- **The title** is split at its first ": " or " - ": the name at 72 px, the rest under
  it at 40 px.
- **Play** is filled in by the route ([play.md, Before playing](play.md#before-playing),
  [ADR-0030](../../../docs/adr/0030-a-games-page-starts-play.md)). The Library
  module knows nothing about the capture card.
- **Four tabs** in a bar that stays under the title bar while you scroll: **People**,
  **Words**, **Story**, each with its count, and **Notes**. Picking one slides the gold
  line to it at once, while dithered cells cover the old content in the direction of
  travel and uncover the new one (`TabWipe`, 340 ms together). A tab opened from far down
  another one starts at its top. Under reduced motion it changes at once.
- **Find** (beside the tabs) works on all tabs at once and the counts follow it. On
  People it dims the stars that do not match instead of removing them; the selection
  and its details stay. On Story it filters the scenes of open chapters only.
- **Loading:** each load takes a number and only the reply to the newest one is
  used, so a slow reply never replaces a newer game.

**Nothing gives the story away.** Hieu plays these games. So a page shows what is true
at the start and covers the rest:

| Covered | What shows instead | Uncover |
|---|---|---|
| Every chapter but the first | "Chapter 2" and its number of scenes, never its real title | click the row; remembered per game |
| What the story changes about a person: arc notes, forms of address from a later scene, notes on them | one line, "Show what the story changes" | click it; covered again with the next person |
| A match of Find in a covered chapter | nothing | open the chapter |
| The game's summary (`card`) | nothing: it is written for the translator | read `game.json` |

A title without a number ("The king dies") is covered as "A chapter" (`chapterName` in
`chapter.ts`).

### People

`CastSky` beside `Person`. Every person is a star; a line joins two who have a form
of address for each other (by name or alias). Places are computed, not stored, from
the names, so the sky looks the same at every visit. The first person is selected on
arrival. The selected star is gold and its lines are brighter; the others stay lapis
and twinkle slowly (drawn once under reduced motion). The sky has no frame and lies
on the page itself. Its height is fixed (`clamp(560px, 70vh, 720px)`), because the
places are percentages and must not move when the text beside it changes.

- **Names** stand on a flat night chip under each star, so no dot runs through the
  letters. In a large cast only names with room show, the important ones first: the
  selected person, what Find matches, the people they speak with, then whoever has
  the most lines. Pointing at a star shows its name.
- **Keyboard:** the sky is one focusable listbox (`aria-activedescendant` points at
  the selected star). The arrow keys select the nearest star that way, Enter or Space
  selects the active one.
- **Person** (a polite live region): name, other names, who they are, and a table of
  the words they use: speaking to, *I*, *you*.

### Words

The fixed terms, kind by kind, set like a dictionary: English, a dotted line,
Vietnamese; a note under it. Two columns, one in a narrow window.

### Story

One row per chapter: a big dithered numeral (a diamond for a prologue), the title,
how many scenes, and Show or Cover. The whole row is the button. An open chapter
shows its "story so far" and its scenes in order.

**The numeral is a lamp** (`ChapterMark`, `lamp()` in `shared/dither/numeral.ts`).
Covered, it is dim lapis. Pointing at the row (or reaching it with the keyboard)
lets gold light rise from its foot to the middle; opening the chapter fills it, and
it stays lit. Only the inside of the letter changes, never the night around it.

```mermaid
stateDiagram-v2
  [*] --> Dark: covered
  Dark --> Half: pointer or focus on the row
  Half --> Dark: it leaves
  Half --> Full: click
  Full --> Half: click again
  Full --> Dark: covered while the pointer is away
```

### Notes

How to translate this game (`register`), who wrote the Brief and when, and three
actions: Set or Change cover, Remove cover (a failure shows its reason there), and
Update the game's text, which the route hands to `PlayEntry`.

### What it remembers

`settings.ts` keeps, per game, the cover's band and the open chapters, in the window's
local storage (`blue-codex.library`), and the game the Library showed last
(`blue-codex.library.game`). It is how the page looks, not part of the game,
so it is not in the game's folder. Anything damaged becomes its default.

## The sky's geometry

`widgets/sky.ts` (pure, tested in `sky.test.ts`):

  - `skyLinks(chars)`: the sorted, unique pairs `[a, b]` (a < b) of
    characters joined by a form of address. A name or alias shared by
    several characters belongs to the first in name order, so the lines
    drawn and the layout's springs join the same stars whatever the order.
  - `layoutSky(chars)`: one point per character in 0.08..0.92. 200 steps of
    a force layout: every pair pushes apart (strength divided by the cast
    size), each link pulls like a spring (rest length shrinking with the
    square root of the cast size), and a weak pull to the centre. Then each axis
    is spread: half stretched to the margins, half evenly spaced, so a big cast
    does not pile up in the middle. Start
    points come from an FNV-1a hash of each name and the work runs in name
    order, so the result is deterministic and order-free.
  - `nearestInDirection(points, from, dir)`: the star the arrow key moves
    to, or null.
  - `nameOrderIn` and `namesThatFit`: which names are important, and which of them
    can show without covering each other or another star.
- **`shared/dither/scenes/sky.ts`**: `skyScene(points, links, selected,
  matches)` returns the Scene: a black sky (nothing but stars on it) with 40 small faint twinkling stars, thin
  lines (solid to 0.0015, gone by 0.004; L 0.26, 0.38 from the selected star,
  0.12 to unmatched stars) and the cast stars (a small core with a halo of
  0.12, σ² 0.0008; lapis at most, the selected one gold).

## Covers

A game's cover is a 240×320 **light map** (76,800 brightness bytes) plus the
settings it was made with (`CoverSettings`: `pixel` fine/bold, `gold`,
`brightness`, `contrast`, `detail`). The frontend makes it from a poster; the
backend only validates and stores it (`set_cover`, `get_cover`,
`remove_cover`, see the backend doc). The poster itself is never stored, and
nothing is written before Save.

- **Cover editor** (`widgets/CoverEditor.svelte`, props `id`, `initial`,
  `onsaved`, `oncancel`): a modal `<dialog>` opened from a game's Notes tab.
  - Drop a poster on the box or click to choose one. It is decoded with
    `createImageBitmap` and kept in memory only while the editor is open; a
    file that is not a picture shows a message. Each load has a token: a
    poster that finishes decoding after a newer one was chosen, or after the
    editor closed, is closed and dropped.
  - Dropping needs `"dragDropEnabled": false` on the window in
    `backend/crates/blue-codex-app/tauri.conf.json`. Tauri 2 takes file drops
    for itself by default (as native drag-drop events), and on Windows the
    page then never receives the HTML5 `drop` event. Blue Codex does not use
    Tauri's drop events. With that off, a file dropped anywhere else in the
    window would make WebView2 open it and replace the app, so
    `+layout.svelte` mounts `lib/app/fileDrop.ts` (`guardFileDrops`): window
    `dragover` and `drop` listeners that cancel the default when the drag
    carries files. They run last (bubbling), so the editor's drop box still
    gets the file first.
  - Crop: the preview is the crop. Drag it (or focus it and use the arrow
    keys) to move the picture; the Zoom slider (×1–×4) tightens it. Pointer
    moves are coalesced with `requestAnimationFrame`, so a drag converts at
    most once per frame. The
    crop box always stays inside the poster; ×1 is the largest 3:4 box that
    fits.
  - Settings: Pixel size Fine/Bold (3 or 4 screen px per cell; since ADR-0042 it changes only
    this preview, the Library and the game's page draw with cells of their own), Gold amount
    0–15%, Brightness −25..25 (−0.25..0.25), Contrast 0.8–2.0, Edge detail
    0–1.5 (narrower than what the backend accepts). The preview redraws live.
    The sliders use `accent-color: var(--lapis)` (gold is not spent on
    controls).
  - It starts from the cover's earlier settings (Change cover) or
    `DEFAULT_COVER` (fine, gold 5%, brightness 0, contrast 1.2, detail 0.6).
    Changing a cover means choosing a poster again, since the old poster was
    not kept.
  - Save calls `setCover(id, map, settings)` and then `onsaved`; the game's
    page closes the editor and reloads the Brief, which reloads the wide
    cover, and focuses the cover button once the reloaded Brief shows it
    (Set cover has become Change cover). Remove cover reloads the same way
    and focuses Set cover. An error stays in the dialog (`errorText`, `role="alert"`).
    Escape or Cancel closes without writing anything. Tab and Shift+Tab wrap
    inside the dialog.
- **Loading a cover** (`widgets/cover.svelte.ts`, `useCover(id, cover)`): used by
  `LibraryPage`, `SmallCover` and `GamePage` with getters for the game id and its `cover`
  settings. When the settings are set it calls `getCover` once, and again only when the id or the
  settings object changes (a reloaded Brief brings a new object, so a saved cover shows at once).
  New settings for the same game keep the old cover until the new map arrives; it is dropped at
  once only when the id changes or the cover is removed. It gives `map` (the bytes and the gold
  amount, or null) and `pending`.
- An uploaded cover keeps its gold in the Library's picture and across the game's page: it is
  the game's picture, and its gold amount is set by the Gold slider (a plateau at the cut turns
  gold whole, see the tone map). The small covers and the crest are drawn without gold.

The conversion and the cover tone map are in
[dithering_guidelines.md](../dithering_guidelines.md#6-poster-covers).

```mermaid
sequenceDiagram
  participant E as CoverEditor
  participant D as shared/dither
  participant A as api.ts
  participant R as Rust (set_cover / get_cover)
  participant V as LibraryPage / GamePage
  E->>E: createImageBitmap(poster), crop + settings
  E->>D: cropTo → 240×320 RGBA → toLightMap
  D-->>E: 76,800 bytes; lightMapScene → live preview
  E->>A: Save: setCover(id, map, settings)
  A->>R: invoke set_cover
  E-->>V: onsaved → Brief reloads (new cover settings)
  V->>A: useCover: getCover(id)
  A->>R: invoke get_cover
  R-->>V: map → the night's picture, or the wide cover
```

Backend: `backend/docs/modules/library.md`. Screens follow board S1 of the
design canvas (https://claude.ai/artifact/HWL9wkXJk7bvYvjjM2u6UT).

Later the game's page also gains the translation's progress and the agent server
switch (ADR-0021).

## Structure

```
lib/modules/library/
├─ api.ts                 listGames, getBrief, getCover/setCover/removeCover, pickGameFolder, importGame + the types (snake_case, as in Rust)
├─ index.ts               export * from './api'
├─ settings.ts            what the pages remember: cover band, open chapters, game chosen last (+ settings.test.ts)
├─ title.ts               splitTitle: a title's name and second half (+ title.test.ts)
├─ widgets/
│  ├─ night.ts            the Library's sky and picture (+ night.test.ts)
│  ├─ OpenButton.svelte   the gold Open link; openButton.ts draws it (+ openButton.test.ts)
│  ├─ GameRow.svelte      the small covers and + (+ GameRow.test.ts)
│  ├─ SmallCover.svelte   one game in the row
│  ├─ CoverEditor.svelte  poster → cover dialog: crop, settings, live preview, Save (+ CoverEditor.test.ts)
│  ├─ cover.svelte.ts     useCover: fetch a game's cover once (+ cover.test.ts, CoverProbe.svelte)
│  ├─ WideCover.svelte    the cover across a game's page, moved by dragging
│  ├─ CastSky.svelte      the people as a sky: canvas, names, keyboard (+ CastSky.test.ts)
│  ├─ Person.svelte       the selected person's details (live region)
│  ├─ sky.ts              sky links, layout, which names fit, arrow-key neighbour (+ sky.test.ts)
│  ├─ TabWipe.svelte      the dithered change between tabs
│  ├─ Words.svelte        terms grouped by kind
│  ├─ Story.svelte        chapters, covered or open
│  ├─ ChapterMark.svelte  a chapter's numeral, lit like a lamp
│  └─ chapter.ts          what a covered chapter may say, and its numeral (+ chapter.test.ts)
└─ pages/
   ├─ LibraryPage.svelte  route / : one full-window picture (+ LibraryPage.test.ts)
   ├─ GamePage.svelte     route /games/[id] (own PageShell under the wide cover) (+ GamePage.test.ts)
   └─ index.ts
routes/games/[id]/+page.svelte   GamePage with Play's PlayEntry inside it
```

## Notes

- Vietnamese stands in `--ink` and the English beside it is muted, so the choices to
  review stand out.
- Scene ids are shown as titles through the Story's scene list; an id that is
  not in the Story is shown as is.
