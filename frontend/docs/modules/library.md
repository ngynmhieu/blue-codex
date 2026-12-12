# Library and the Brief page (frontend)

## Overview

- **Library** (`/`): the opening image (the hero), then the **shelf**: one
  `CoverCard` per game in
  the games folder (3:4 dithered cover, status, title, a progress meter at 0%
  and the size of its Brief as "N characters · N terms · N scenes"). The whole
  card is one link to the Brief and lifts 6px on hover or focus. The status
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
  over the sky, top-left in the column (62 px from the top, h1 56 px,
  at most 520 px wide). The text layer has `pointer-events: none`, so the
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
  art size, the column width, the ratio or the font state really changed (a new scene makes the canvas repaint), never per frame;
  before the font has loaded a resize still swaps the book's width, with
  blank pages (the letters would come out in a fallback face). A failed font
  load is ignored: the pages stay blank. On unmount the observer is
  disconnected and the timer cleared. Under jsdom there is no
  `document.fonts` and `rasterizePageText` returns `NO_TEXT`. The left page's
  lines start at u −0.80 so that at the 960 px minimum window they end short
  of the gutter (see dithering_guidelines.md, "Writing on a page").
- **Gold:** the Vietnamese line on the right page is the Library's one gold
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
  MS --> R{"art size, column, dpr or<br/>font state changed?"}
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
under it, in the cover-title style (display face, 24 px), `--ink-muted`,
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

- **Brief** (`/games/<id>`): read-only view of one game's Brief (ADR-0019).
  - Header: a 3:4 cover on the left: the game's own cover (with its gold and
    the lantern), or else the `crest` scene drawn through `withoutGold`, so it
    stays dark and lapis. Under it, **Set cover** (no cover yet) or **Change
    cover** and **Remove cover**; a failed removal shows its reason there.
    Then the title, the game card, the register ("How to translate") and who
    wrote it.
  - Tabs **Cast**, **Glossary**, **Story**, each with its count.
  - **Find** filters all three at once (names, English, Vietnamese, notes,
    scene titles and summaries); the tab counts show how many match. In the
    Cast's Sky view it does not remove stars: it dims the ones that do not
    match (and their lines and names). With no match at all the sky stays,
    every star dimmed, and the selection and panel are kept; a "Nothing
    matches" line shows above the sky. A selected star keeps its gold even
    when Find dims it. In List view it filters the cards, and "Nothing
    matches" shows when none is left.
  - Loading: each Brief load takes a sequence number and only the reply to
    the newest load is used, so a slow reply (an earlier game, or an earlier
    reload of the same one) never overwrites a newer Brief.
  - **Cast** has a **Sky | List** segmented control (Sky by default, buttons
    with `aria-pressed`).
    - **Sky:** `CastSky` beside `CastPanel`. Every character is a star; a
      line joins two characters when either has a form of address for the
      other (by name or alias). Positions are computed, not stored: a force
      layout seeded by the names, so the sky looks the same every visit and
      does not depend on the order of the cast. The first character is
      selected when the Brief opens. The selected star is the screen's one
      gold thing and its lines are brighter; the other stars stay lapis and
      twinkle slowly (drawn once under reduced motion). Names are HTML labels
      over the canvas, a few px below each star, in `--ink` on a flat
      `--night-100` chip (`--radius-xs`), dimmed to `--ink-faint` by Find.
      The sky box has a fixed height (`clamp(560px, 70vh, 720px)`), not the
      panel's: star positions are percentages, so a box that followed the
      panel would move every star when the selection changes. The panel sits
      at the top of its column and scrolls inside the same maximum height.
    - **Keyboard:** the sky is one focusable listbox (`aria-activedescendant`
      points at the selected star's option). The arrow keys select the nearest
      star that way (sideways distance counts double; nothing happens when no
      star lies that way), Enter or Space selects the active star, a click on
      a name selects it.
    - **Panel:** `CastPanel` (a polite live region) shows the selected
      character's name with the gold `Gloss` growing under it, aliases,
      description, what the story reveals and from which scene ("From
      Partings"), and the table of forms of address: to whom, the word for
      "I", the word for "you", and from which scene ("the start" when
      always).
    - **List:** `CastList`, a card per character with the same data, for
      reading every table quickly.
  - **Glossary:** terms grouped by kind, English beside the Vietnamese.
  - **Story:** each chapter with its "story so far" and its scenes in order,
    with their ids (the ids the Cast's "from" refers to).

```mermaid
flowchart LR
  BP[BriefPage<br/>brief, Find, selected, Sky/List] -->|characters, selected,<br/>matches, onselect| CS[CastSky<br/>listbox + names]
  BP -->|character, sceneTitle| CP[CastPanel<br/>live region + Gloss]
  BP -->|filtered characters| CL[CastList]
  CS --> SKY[widgets/sky.ts<br/>skyLinks, layoutSky,<br/>nearestInDirection]
  CS -->|points, links,<br/>selected, matches| SS[shared/dither<br/>skyScene]
  SS --> DC[DitherCanvas<br/>animated twinkle]
  CS --> DC
```

- **`widgets/sky.ts`** (pure, tested in `sky.test.ts`):
  - `skyLinks(chars)`: the sorted, unique pairs `[a, b]` (a < b) of
    characters joined by a form of address. A name or alias shared by
    several characters belongs to the first in name order, so the lines
    drawn and the layout's springs join the same stars whatever the order.
  - `layoutSky(chars)`: one point per character in 0.08..0.92. 200 steps of
    a force layout: every pair pushes apart (strength divided by the cast
    size), each link pulls like a spring (rest length shrinking with the
    square root of the cast size), and a weak pull to the centre. Start
    points come from an FNV-1a hash of each name and the work runs in name
    order, so the result is deterministic and order-free.
  - `nearestInDirection(points, from, dir)`: the star the arrow key moves
    to, or null.
- **`shared/dither/scenes/sky.ts`**: `skyScene(points, links, selected,
  matches)` returns the Scene: a black sky (a faint horizon band along the
  bottom only, so no dot lattice) with 40 small faint twinkling stars, thin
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
  `onsaved`, `oncancel`): a modal `<dialog>` opened from the Brief header.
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
  - Save calls `setCover(id, map, settings)` and then `onsaved`; the Brief
    page closes the editor and reloads the Brief, which reloads the header
    cover, and focuses the cover button once the reloaded Brief shows it
    (Set cover has become Change cover). Remove cover reloads the same way
    and focuses Set cover. An error stays in the dialog (`errorText`, `role="alert"`).
    Escape or Cancel closes without writing anything. Tab and Shift+Tab wrap
    inside the dialog.
- **Loading a cover** (`widgets/cover.svelte.ts`, `useCover(id, cover,
  fallback)`): used by `CoverCard` and the Brief header with getters for the
  game id and its `cover` settings. When the settings are set it calls
  `getCover` once, and again only when the id or the settings object
  changes (a reloaded Brief brings a new object, so a saved cover shows at
  once). New settings for the same game keep the old cover on screen until
  the new map arrives, so the header does not flash the crest; the cover is
  dropped at once only when the id changes or the cover is removed. It gives the `scene` (`lightMapScene(map, gold)`), the `cellPx` from
  the pixel setting, and `own` (true once the cover loaded, which turns the
  lantern on). With no cover, while loading, or when `getCover` fails it
  gives the fallback: `withoutGold(crest)` on the shelf (a module-level
  value in `CoverCard`, so its identity is stable for the key) and in the
  header. On the Library the hero's Vietnamese line is the one gold thing, so the
  shelf crests do not reach gold. The canvas is keyed on the scene, since `DitherCanvas` reads
  `cellPx` and `lantern` when it mounts.
- An uploaded cover keeps its gold wherever it is drawn, on the shelf and in
  the Brief header: it is the game's picture, and its gold amount is set by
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
  participant V as CoverCard / Brief header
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

**Play** (`/play`) is still a placeholder; Phase 2 builds it (ADR-0022). In
Phase 2 the Brief page also gains the game's translation progress and the
agent server switch (ADR-0021).

## Structure

```
lib/modules/library/
├─ api.ts                 listGames, getBrief, getCover/setCover/removeCover, pickGameFolder, importGame + the types (snake_case, as in Rust)
├─ index.ts               export * from './api'
├─ widgets/
│  ├─ CoverCard.svelte    a game on the Library shelf, with its cover (+ CoverCard.test.ts)
│  ├─ AddGameCard.svelte  the last shelf tile: pageCard art, folder picker → import (+ AddGameCard.test.ts)
│  ├─ CoverEditor.svelte  poster → cover dialog: crop, settings, live preview, Save (+ CoverEditor.test.ts)
│  ├─ cover.svelte.ts     useCover: fetch a game's cover once, fall back to the crest
│  ├─ CastSky.svelte      the Cast as a sky: canvas, names, keyboard (+ CastSky.test.ts)
│  ├─ CastPanel.svelte    the selected character's details (live region)
│  ├─ sky.ts              sky links, force layout, arrow-key neighbour (+ sky.test.ts)
│  ├─ CastList.svelte     characters, arc notes, forms of address (the List view)
│  ├─ GlossaryList.svelte terms grouped by kind
│  └─ StoryOutline.svelte chapters and scenes
└─ pages/
   ├─ LibraryPage.svelte  route / (full-width hero, own PageShell for text and shelf) (+ LibraryPage.test.ts: shelf, reload errors, hero writing)
   ├─ BriefPage.svelte    route /games/[id] (+ BriefPage.test.ts)
   └─ index.ts
routes/games/[id]/+page.svelte   passes page.params.id to BriefPage
(art is live: the hero draws `codexPage`, the Add card `pageCard`, the cards and the Brief header draw the game's cover (`lightMapScene`) or `withoutGold(crest)`, the Cast sky draws `skyScene`, all with DitherCanvas, see dithering_guidelines.md)
```

## Notes

- Vietnamese renderings use `--font-read` in `--ink` (the English beside
  them is muted) so the choices to review stand out. The Brief page keeps
  gold for the selected star and its Gloss only: the register box, "story so
  far" and arc labels use night and lapis.
- Scene ids are shown as titles through the Story's scene list; an id that is
  not in the Story is shown as is.
