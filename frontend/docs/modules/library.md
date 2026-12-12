# Library and the Brief page (frontend)

## Overview

- **Library** (`/`): the hero, then the **shelf**: one `CoverCard` per game in
  the games folder (3:4 dithered cover, status, title, a progress meter at 0%
  and the size of its Brief as "N characters · N terms · N scenes"). The whole
  card is one link to the Brief and lifts 6px on hover or focus. A game whose
  files cannot be read shows "Cannot read" and the reason. The last tile is a
  dashed "Add a game" card naming the folder to copy a game into (with a
  headline when the shelf is empty).
  - The hero art is two stacked `DitherCanvas` boxes (depth motion): a far
    `stars` layer (cell 4, slow twinkle, ignores the pointer) and a near
    `bookCutout` layer (cell 3, lantern). Each canvas listens on its own parent
    box, so only the near box receives the pointer.
  - Until covers exist (a later task) every card draws the `crest` scene; the
    card takes an optional `scene` prop for that.
- **Brief** (`/games/<id>`): read-only view of one game's Brief (ADR-0019).
  - Header: a 3:4 cover on the left (the `crest` scene drawn through
    `withoutGold`, so it stays dark and lapis; the header cover slot in
    `BriefPage.svelte` is where the game's own cover goes),
    then the title, the game card, the register ("How to translate") and who
    wrote it.
  - Tabs **Cast**, **Glossary**, **Story**, each with its count.
  - **Find** filters all three at once (names, English, Vietnamese, notes,
    scene titles and summaries); the tab counts show how many match. In the
    Cast's Sky view it does not remove stars: it dims the ones that do not
    match (and their lines and names). With no match at all the sky stays,
    every star dimmed, and the selection and panel are kept. A selected star
    keeps its gold even when Find dims it. In List view it filters the cards,
    and "Nothing matches" shows when none is left.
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
      over the canvas.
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
  matches)` returns the Scene: a dim sky with 40 faint twinkling stars, the
  lines (brighter from the selected star, dimmer to unmatched stars) and the
  cast stars (lapis at most, the selected one gold).

Backend: `backend/docs/modules/library.md`. Screens follow board S1 of the
design canvas (https://claude.ai/artifact/HWL9wkXJk7bvYvjjM2u6UT).

**Play** (`/play`) is still a placeholder; Phase 2 builds it (ADR-0022). In
Phase 2 the Brief page also gains the game's translation progress and the
agent server switch (ADR-0021).

## Structure

```
lib/modules/library/
├─ api.ts                 listGames, getBrief + the Brief types (snake_case, as in Rust)
├─ index.ts               export * from './api'
├─ widgets/
│  ├─ CoverCard.svelte    a game on the Library shelf (+ CoverCard.test.ts)
│  ├─ CastSky.svelte      the Cast as a sky: canvas, names, keyboard (+ CastSky.test.ts)
│  ├─ CastPanel.svelte    the selected character's details (live region)
│  ├─ sky.ts              sky links, force layout, arrow-key neighbour (+ sky.test.ts)
│  ├─ CastList.svelte     characters, arc notes, forms of address (the List view)
│  ├─ GlossaryList.svelte terms grouped by kind
│  └─ StoryOutline.svelte chapters and scenes
└─ pages/
   ├─ LibraryPage.svelte  route /
   ├─ BriefPage.svelte    route /games/[id] (+ BriefPage.test.ts)
   └─ index.ts
routes/games/[id]/+page.svelte   passes page.params.id to BriefPage
(art is live: the hero draws `stars` and `bookCutout`, the cards and the Brief header draw `crest`, the Cast sky draws `skyScene`, all with DitherCanvas, see dithering_guidelines.md)
```

## Notes

- Vietnamese renderings use `--font-read` in `--ink` (the English beside
  them is muted) so the choices to review stand out. The Brief page keeps
  gold for the selected star and its Gloss only: the register box, "story so
  far" and arc labels use night and lapis.
- Scene ids are shown as titles through the Story's scene list; an id that is
  not in the Story is shown as is.
