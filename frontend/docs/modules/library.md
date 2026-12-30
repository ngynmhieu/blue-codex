# Library and a game's page (frontend)

## Overview

- **Library** (`/`): the opening image (the hero), then the **shelf**: one
  `CoverCard` per game in
  the games folder (3:4 dithered cover, status, title, a progress meter at 0%
  and the size of its Brief as "N people, N words"). The whole
  card is one link to the game's page and lifts 6px on hover or focus. The status
  label above the title is one of three, picked in this order:
  - **Cannot read** (in `--warn`, with the reason under the title): the game
    has an `error`;
  - **No Brief yet**: no error and all three counts (characters, terms,
    scenes) are zero, i.e. the game folder exists but has no Brief;
  - **Brief ready** (a lapis diamond, then the label in muted ink, never
    gold: the screen's gold is not spent on status): anything else.
  The last tile is always the **Add a game** card (below).
  - A card draws the game's own cover when it has one (see **Covers** below),
    otherwise `withoutGold(crest)` (the optional `scene` prop sets that
    fallback).

### The opening image (hero)

`LibraryPage` is the one page that places its own `PageShell`: the route
(`routes/+page.svelte`) renders it bare, so the hero can span the full width
of the content box under the title bar, while the hero's text and the shelf
each sit in a `PageShell` and line up with the page column.

- **The art:** one `DitherCanvas` in a full-width box 440 px high (cell 2,
  `ground="night"`, `lantern`, `animated`) drawing `heroScene`, a
  `codexPage(text, half)` scene: a huge open book seen up close, spanning
  exactly the content column (its outer page edges line up with the first
  cover card's left edge and the column's right edge), its pages running
  off the bottom into the shelf, stars in the sky above (see
  [dithering_guidelines.md, Page scenes](../dithering_guidelines.md#page-scenes)).
- **The text** ("Your library" label, the h1 "The codex that knows the
  story", and the count "N games · N with a Brief" or "No games yet") lies
  over the sky, top-left in the column (62 px from the top, the h1 on one line). The text layer has `pointer-events: none`, so the
  pointer anywhere over the hero reaches the canvas's Lantern.
- **The book's width:** the hero's `PageShell` holds a zero-height probe
  (`<div class="column">`) before the intro; its box is the content column
  (PageShell's width minus its side padding). On mount LibraryPage measures
  the art box and the probe with `getBoundingClientRect`, and the book's
  half-width is `column / (2 · art width)` (PageShell is centred, and so is
  the book). A `ResizeObserver` watches both the art box and the probe (the
  column stops growing at PageShell's 1280 px while the art keeps growing)
  and measures again 200 ms after the last resize.
- **The writing:** `heroScene` (a `$state`) starts as
  `codexPage(NO_TEXT, 0.5)` and, on mount, becomes `codexPage(NO_TEXT,
  half)`: blank pages of the right width. When `document.fonts.load('700
  28px "Cormorant Garamond"', text)` resolves (`text` is all of `PAGE_LINES`
  joined: the 700 face is split into latin and vietnamese files and the
  browser loads only those whose unicode-range covers the text, so without
  it the gold line's ừ, ị, ẵ would be drawn in a fallback face), it becomes
  `codexPage(rasterizePageText(PAGE_LINES, { width: column, height }, cell), half)`:
  the mask covers the book's width (the column) by the hero's height at one
  mask pixel per dither cell, `cell = 2 / devicePixelRatio` CSS px (the hero
  canvas's `cellPx` is `HERO_CELL_PX` = 2, finer than the other art's 3 or 4
  so the letters get about 1.5× more cells across), so the strokes stay solid at 175 %
  Windows scaling. A `matchMedia('(resolution: <dpr>dppx)')` listener
  measures again when the scaling changes (it matches only the current ratio,
  so it is set up again for each new one). The scene is rebuilt only when the
  art size, the column width, the ratio, the font state or `goldLine` really changed (a new scene makes the canvas repaint), never per frame;
  before the font has loaded a resize still swaps the book's width, with
  blank pages (the letters would come out in a fallback face). A failed font
  load is ignored: the pages stay blank. On unmount the observer is
  disconnected and the timer cleared. Under jsdom there is no
  `document.fonts` and `rasterizePageText` returns `NO_TEXT`. The left page's
  lines start at u −0.80 so that at the 960 px minimum window they end short
  of the gutter (see dithering_guidelines.md, "Writing on a page").
- **What lies on the book:** the route may pass a `notice`, which stands right under the hero
  and may reach up over it: the [update's ribbon](update.md). The route then sets
  `goldLine={false}`, and the Vietnamese line is written in ink, so the ribbon is the one gold
  thing.
- **Gold:** otherwise the Vietnamese line on the right page is the Library's one gold
  thing. While the pointer is over the hero it writes itself left to right
  and starts again; at rest (and under reduced motion) it is complete. The
  app's scroll area (`tabindex="-1"`, focused after each navigation) does not
  turn the hero's Lantern on (DitherCanvas ignores tabindex -1 hosts): it used
  to, so the line kept rewriting itself and looked cut off ("Từng câu thoại d")
  with the pointer away. The
  old `stars` + `bookCutout` layers are gone (the scenes are still exported
  by `shared/dither`).

```mermaid
flowchart LR
  M[LibraryPage mounts] --> MS["measure: art box + column probe<br/>(getBoundingClientRect)"]
  RO[ResizeObserver on the art box and the column] -->|debounced 200 ms| MS
  MS --> R{"art size, column, dpr, font state<br/>or goldLine changed?"}
  F["document.fonts.load(700 Cormorant, PAGE_LINES text)"] -->|resolved| R
  R -->|"yes, font not loaded"| N["heroScene = codexPage(NO_TEXT, half)<br/>half = column / 2·art width"]
  DPR["matchMedia resolution change"] --> MS
  R -->|"yes, font loaded"| T["rasterizePageText(PAGE_LINES,<br/>column × hero height,<br/>cell = 2 / dpr)"]
  T --> S["heroScene = codexPage(text, half)"]
  N --> D[DitherCanvas repaints]
  S --> D
```

### Add a game card

`widgets/AddGameCard.svelte` (prop `onadded(id)`) is pure art: a `<button>`
whose accessible name is "Add a game", holding a 3:4 box with
`DitherCanvas scene={pageCard} cellPx={2} lantern` (one upright blank page,
folded corner, a bold + in ink; no gold) and only the title "Add a game"
under it, in `--ink-muted`,
`--ink` on hover or focus. Like a cover card it lifts 6 px on hover or focus;
the Lantern lights the page and the + grows. No instructions, no path.

- **Click:** `pickGameFolder()` opens the system folder picker. Cancel
  (`null`): nothing happens. A path: `importGame(path)`, then `onadded(id)`;
  `LibraryPage` reloads `listGames()`, so the new game appears on the shelf.
  If that reload fails, the shelf stays as it was and the reason shows above
  it (`role="alert"`, `--warn`); only a failed first load, with no shelf yet,
  shows the reason alone.
- **Busy:** from the click until the import ends the button has
  `aria-busy="true"` (progress cursor) and ignores further clicks.
- **Refusal:** a rejected pick or import shows its sentence (`errorText`)
  under the card in `--warn` with `role="alert"` (for example 'A game called
  "fft" is already in your library.'). A later successful import clears it.
- The copy itself (checks, temp folder, rename) is in the backend doc:
  [backend/docs/modules/library.md, Importing a game](../../../backend/docs/modules/library.md#importing-a-game).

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
  Library (`DitherButton`). It is there too while the game loads or cannot be opened.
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
local storage (`blue-codex.library`). It is how the page looks, not part of the game,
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
  - Settings: Pixel size Fine/Bold (3 or 4 screen px per cell), Gold amount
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
- **Loading a cover** (`widgets/cover.svelte.ts`, `useCover(id, cover,
  fallback)`): used by `CoverCard` and `GamePage` with getters for the
  game id and its `cover` settings. When the settings are set it calls
  `getCover` once, and again only when the id or the settings object
  changes (a reloaded Brief brings a new object, so a saved cover shows at
  once). New settings for the same game keep the old cover on screen until
  the new map arrives, so the page does not flash the crest; the cover is
  dropped at once only when the id changes or the cover is removed. It gives the `scene` (`lightMapScene(map, gold)`), the `cellPx` from
  the pixel setting, `map` (the bytes and the gold amount, for `WideCover`), and `own` (true once the cover loaded, which turns the
  lantern on). With no cover, while loading, or when `getCover` fails it
  gives the fallback: `withoutGold(crest)` on the shelf (a module-level
  value in `CoverCard`, so its identity is stable for the key). On the Library the hero's Vietnamese line is the one gold thing, so the
  shelf crests do not reach gold. The canvas is keyed on the scene, since `DitherCanvas` reads
  `cellPx` and `lantern` when it mounts.
- An uploaded cover keeps its gold wherever it is drawn, on the shelf and across
  the game's page: it is the game's picture, and its gold amount is set by
  the Gold slider (a plateau at the cut turns gold whole, see the tone map).
  The crest fallback is always drawn without gold.

The conversion and the cover tone map are in
[dithering_guidelines.md](../dithering_guidelines.md#6-poster-covers).

```mermaid
sequenceDiagram
  participant E as CoverEditor
  participant D as shared/dither
  participant A as api.ts
  participant R as Rust (set_cover / get_cover)
  participant V as CoverCard / GamePage
  E->>E: createImageBitmap(poster), crop + settings
  E->>D: cropTo → 240×320 RGBA → toLightMap
  D-->>E: 76,800 bytes; lightMapScene → live preview
  E->>A: Save: setCover(id, map, settings)
  A->>R: invoke set_cover
  E-->>V: onsaved → Brief reloads (new cover settings)
  V->>A: useCover: getCover(id)
  A->>R: invoke get_cover
  R-->>V: map → lightMapScene(map, gold) → DitherCanvas + lantern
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
├─ settings.ts            what the page remembers per game: cover band, open chapters (+ settings.test.ts)
├─ widgets/
│  ├─ CoverCard.svelte    a game on the Library shelf, with its cover (+ CoverCard.test.ts)
│  ├─ AddGameCard.svelte  the last shelf tile: pageCard art, folder picker → import (+ AddGameCard.test.ts)
│  ├─ CoverEditor.svelte  poster → cover dialog: crop, settings, live preview, Save (+ CoverEditor.test.ts)
│  ├─ cover.svelte.ts     useCover: fetch a game's cover once, fall back to the crest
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
   ├─ LibraryPage.svelte  route / (full-width hero, own PageShell for text and shelf) (+ LibraryPage.test.ts)
   ├─ GamePage.svelte     route /games/[id] (own PageShell under the wide cover) (+ GamePage.test.ts)
   └─ index.ts
routes/games/[id]/+page.svelte   GamePage with Play's PlayEntry inside it
```

## Notes

- Vietnamese stands in `--ink` and the English beside it is muted, so the choices to
  review stand out.
- Scene ids are shown as titles through the Story's scene list; an id that is
  not in the Story is shown as is.

## The book (being built)

The Library will be an open book as wide as the window ([ADR-0042](../../../docs/adr/0042-the-library-is-a-drawn-book.md),
[plan](../../../docs/library-book/plan.md)). So far it can be seen only in development, with
`npm run book` (`DevBookPage`, [tools/book](../../../tools/book/README.md)). The app still shows the shelf above.

`widgets/Book.svelte` holds it together. It gets `at`, the place where the book is open (0 the opening,
1 the next spread, 1.5 a page half turned), the number of `spreads`, and `page`, which says what
stands on each page.

```mermaid
flowchart LR
  AT["at"] --> B["Book"]
  B -->|"the open spread<br/>and its neighbours"| P["Paper, left and right"]
  P -->|"a picture of the page"| B
  L["layout.ts<br/>where the book lies,<br/>how far it is open"] --> S & N
  B --> S["stage.ts<br/>graphics card: night, bent page, dots"]
  B -->|"no graphics card,<br/>or it is lost"| N["still.ts<br/>the same book, standing still"]
```

- **At rest** the sharp words lie above the picture. They fade out within a twentieth of a page as it
  starts to turn. In a window of 1700 px and wider the opening's lines always stay in dots.
- **It is drawn only when something changes:** the page, the light under the pointer, or the stars of
  the opening (30 times a second). While a page moves, as often as the screen shows a picture.
- **When the size of the window changes** the book waits 0.2 s, then is drawn anew.
- **When the graphics card is lost** the still book shows at once; when it is back the pages are sent to
  it again. With reduced motion a half-turned page is never shown and the stars stand still.
- **Leaving the page** frees the pictures and the graphics card.

### The pages of the book

**The opening** (`widgets/OpeningPage.svelte`) has one line of the first game that names one
([backend](../../../backend/docs/modules/library.md)): English on the left, Vietnamese in gold and the game's title
on the right. Without such a line the paper is blank. A line of more than 110 letters gets smaller letters.

**The stamps** (`widgets/StampPage.svelte`, one page; `widgets/Stamp.svelte`, one place). `book/layout.ts` says how many stand
on a page and where: 2 large ones with up to 4 things ("Add a game" counts), then 2 × 2 to 3 × 2, and 4 × 3 in a large window.
After the last game comes "Add a game", then empty places with a thin frame.

| Place | Looks like | A screen reader says |
|---|---|---|
| A game | its cover as a stamp, without gold; its name on one line, cut with "…" | the whole name; "no Brief yet" if so |
| Pointed at, or reached with Tab | 12 px higher and lit in its gold; with reduced motion only the gold | |
| Cover not there yet | a blank stamp | |
| No cover, or a broken one | the crest | |
| Game cannot be read | "Cannot read" in a frame | "…, cannot be read" |
| Add a game | a frame with a +; faint, with "Adding…", while it works | the same words |

If two names would be cut to the same words, what follows the colon stands there (`book/names.ts`). A refusal to add a
game stands at the top of the right page, in ink. `book/adding.svelte.ts` keeps it beside the pages, so turning one does not lose it.

**The covers** (`book/covers.svelte.ts`):

```mermaid
flowchart LR
  N["the open spread,<br/>then its neighbours"] --> Q["waiting"]
  Q -->|"4 at a time"| G["getCover"]
  G -->|"arrives"| P["two pictures in grey:<br/>quiet, and with gold"]
  G -->|"fails"| C["the crest"]
  P & C --> K["kept: the 96<br/>that were near last"]
  K --> S["the stamp is painted again,<br/>only its own box"]
  Q -.->|"you went on"| X["not fetched"]
```

`book/stamp.ts` draws the stamp: a dark mount, paper with a punched edge, and the cover, made smaller smoothly and
dithered only at the end by the book. A cover set to Bold gets cells twice as large.
