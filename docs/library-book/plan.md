# The plan: building the Library as a book

**Status: waiting for Hieu's approval.** No app code is written yet. What Hieu agreed to is in
[README.md](README.md); this file says how to put it into the app, what to watch for, how to
review it and how to know it works. It is written so that you do not need to read the code. File
and function names are there only so they can be found. Names marked **new** do not exist yet.

**In short**

- The book becomes the Library's one screen. It is a real web page (words, links, buttons) lying on
  a drawn book. When a page turns, the app takes a picture of the words and bends it with the paper.
- The graphics card draws the book, as in the prototype. If it cannot, the same page lies on a
  still drawing of the book and changes at once instead of turning. There is never a second Library.
- Clicking a stamp turns to the game's page in the book. People, Words, Story, Notes and Find keep
  the page they have today, one click further. Nothing is lost and little is rebuilt.
- One pull request, nine steps. The new book is built beside the old Library and replaces it in
  step 7, so the app works after every step.

**Words used here.** A *spread* is two facing pages. The *opening* is the spread the app starts
with, the *stamps* are the spreads after it. A *cell* is one dot of the dither: 2 × 2 real pixels of
the screen. The *Brief page* is today's page of a game with its four tabs.

## What the prototype taught

I ran the prototype in headless Chromium on Linux, with the graphics card imitated in software. The
sizes are the inside of the window, title bar included.

| Tried | Seen | So the plan |
|---|---|---|
| Sharp words over drawn ones | They do **not** lie exactly over each other: the drawn ones stand 1.2 px higher at 22 px, 2.5 px at 40 px and 4.1 px at 72 px | takes each word's place from the page itself (part 1); tried on the same words, the difference is 0 |
| The graphics card's picture is lost, then comes back | The book is gone for good, with dark words on a dark ground | must handle it |
| 30 games, each opened once, 1280 × 760 | Pictures in graphics memory grow from 8 to 66 MB and are never freed | keeps only the pages near you |
| 300 games at 2560 × 1396 | All spreads are drawn at once: a stop of 0.7 s, and 82 MB | draws a spread only when you come near it |
| Drawing one frame without a graphics card, 1280 × 760 | About 55 ms: a page turn would stutter | changes pages at once on such a computer |
| 960 × 600, the smallest window | 2 × 2 stamps a page; the last line of a game's page is cut off | says what gives way first |
| 175 % Windows scaling on a 2560 px screen | The app sees a window of about 1463 px, so 3 × 2 stamps a page, not 4 × 3 | asks Hieu (question 5) |
| Gold on the paper | Too close to the paper's blue: contrast 1.5 to 1. The app's gold focus ring and its orange for problems cannot be seen there | writes those in ink on paper |

---

## 1. How we build it

### The approach, and what else was considered

**Recommended: one real page, drawn from itself.** The words, links and buttons of a spread are
ordinary page elements. The browser places them, wraps long titles and reads them to a screen
reader. A *painter* then asks the browser where every line of text stands and draws those lines
into the page's picture, with the same font at the same place. The words are written once, so the
sharp and the drawn ones cannot drift apart, and the painter needs no idea of what Play or the
update put on the page.

| Alternative | Why not |
|---|---|
| **Copy the prototype as it is.** It works out every position itself and builds words and buttons from that | The words are 1 to 4 px off. Play's part of the page has some ten states that would all need positions by hand. It is one file without parts that can be tested |
| **Bend the page with the browser's own 3D effects,** no WebGL | The paper cannot curve and the dots tilt with it, so it is not the same dither any more |
| **Draw everything with today's engine** (`DitherCanvas`, on the processor) | It asks one function for the brightness of every cell. At 2560 × 1396 that is about 0.9 million cells a frame. Today's opening image already takes about 21 ms for 0.16 million |
| **Keep today's shelf for computers without WebGL2** | Two Libraries to maintain, and the second would never be looked at |

### How it fits together

```mermaid
flowchart TB
  subgraph routes["routes: put the modules together"]
    G["(book)/+layout<br/>one book for / and /games/id"]
    B["games/id/brief<br/>the Brief page"]
  end
  subgraph lib["modules/library"]
    BP["BookPage + Book<br/>which spread, wheel, keys"]
    L["layout.ts, turn.ts<br/>sums only, no drawing"]
    ST["stage.ts + shaders.ts<br/>night, book, bent page"]
    STILL["still.ts<br/>the same book, not moving"]
    CO["covers.ts<br/>pictures near you"]
    GP["GamePage<br/>as today"]
  end
  subgraph shared["shared"]
    PA["paper<br/>Paper, PaperArt, paint.ts"]
    GL["dither/gl.ts<br/>graphics card, dither step"]
    EN["dither/engine.ts<br/>the one drawing loop"]
  end
  PE["Play: PlayEntry"] -->|snippet| G
  UP["Update: UpdateRibbon"] -->|snippet| G
  G --> BP --> L & ST & STILL & CO
  B --> GP
  BP --> PA
  PE & UP -.->|"draw on paper with"| PA
  ST --> GL & EN
```

- **The Library still knows nothing about Play or updates.** The route hands both over as it does
  today. They get a new shared tool, `PaperArt`, to draw something on whatever paper they lie on.
- **The book's own drawing stays in the Library module,** because no other screen uses it. Only the
  general parts go to `shared/`.
- **Rust does not change.** The book uses `list_games`, `get_cover` and `import_game` as they are.

### From your game list to the paper

```mermaid
flowchart LR
  LG["list_games"] --> LO["layout.ts<br/>stamps per page,<br/>which game where"]
  LO --> DOM["the page itself<br/>words, links, buttons"]
  GC["get_cover<br/>only near spreads"] --> ART["art on the page<br/>stamps, cover, Play, ribbon"]
  DOM -->|"where each line stands"| P["paint.ts"]
  ART -->|"drawn in grey"| P
  P --> T["page picture<br/>1: paper and art, 2: words"]
  T --> S{"can the graphics<br/>card draw?"}
  S -->|yes| W["stage.ts: bend, light, dither"]
  S -->|no| N["still.ts: lie flat, dither"]
  W & N --> SCREEN["the dots"]
  DOM -->|"at rest"| SHARP["the sharp words above"]
```

A page's picture has two layers, *paper and art* and *words*. At rest only the first is shown and
the sharp words lie above it. In motion both are shown and the sharp words are hidden. One picture
does both, where the prototype keeps two.

### How a page moves

```mermaid
stateDiagram-v2
  [*] --> Opening: the app starts
  Opening --> Stamps: scroll
  Stamps --> Opening: scroll back
  Stamps --> Stamps: scroll
  Stamps --> Game: click a stamp
  Game --> Stamps: All games
  Game --> Game: scroll
  Game --> Brief: a link
  Brief --> Game: the door
  Game --> Playing: Play
  Playing --> Game: Leave
```

Keys and the page's edges do the same as scrolling. The clicked stamp grows into the big cover while
the page turns, and shrinks back into its place on the way home.

**Addresses.** `/` is the opening and the stamps, `/games/<id>` is a game's page in the book, and
the Brief page moves to `/games/<id>/brief`. Because a game keeps its own address, Leave from Play
works as today. One book has to stay alive between `/` and `/games/<id>`, or the page could not
turn between them. SvelteKit does this with a *route group*: a folder in round brackets whose
layout stays while the pages inside change.

### Files

All paths are under `frontend/src/`.

| | File | What it is |
|---|---|---|
| **New** | `lib/shared/paper/Paper.svelte` | one paper page: holds its words, collects its art, asks to be painted again when something changes |
| **New** | `lib/shared/paper/PaperArt.svelte` | a box on a page that is drawn, not written: a stamp, the cover, Play, the arrow, the ribbon |
| **New** | `lib/shared/paper/paint.ts` | the painter: reads where the lines stand, draws them and the art into the page's picture |
| **New** | `lib/shared/dither/gl.ts` | starts WebGL2, compiles, makes and frees pictures, the last dither step, a lost graphics card |
| **New** | `lib/modules/library/book/layout.ts` | sums: size of the book, stamps per page, how many spreads, on which spread a game is |
| **New** | `lib/modules/library/book/turn.ts` | sums: where the book is open, what the wheel and the keys do, when a page falls into place |
| **New** | `lib/modules/library/book/shaders.ts`, `stage.ts` | the night landscape and the bent page, taken over from the prototype |
| **New** | `lib/modules/library/book/still.ts` | the same open book as one still picture, drawn without WebGL |
| **New** | `lib/modules/library/book/stamp.ts` | a stamp's punched edge and picture, and its way into the big cover |
| **New** | `lib/modules/library/book/covers.ts` | loads covers near you, forgets those far away |
| **New** | `lib/modules/library/title.ts` | splits "Name: Second half"; today inside `GamePage.svelte` |
| **New** | `lib/modules/library/widgets/` `Book`, `OpeningPages`, `StampPages`, `GamePages`, `AddStamp` (`.svelte`) | the book and what stands on its pages |
| **New** | `lib/modules/library/pages/BookPage.svelte` | loads the games, holds the book |
| **New** | `routes/(book)/+layout.svelte` and its two `+page.svelte` | one book for both addresses |
| **New** | `routes/games/[id]/brief/+page.svelte` | the Brief page |
| **New** | `lib/modules/library/pages/DevBookPage.svelte`, `routes/dev/book/+page.svelte` | development only, like the fake game: the book with invented games. `BookPage` is told where games and covers come from, so this page can hand it invented ones; Play and the ribbon are put in by the route, as in the app |
| **New** | `tools/book/check.mjs` (from the repo root) | takes the pictures and measures (part 4) |
| **Changed** | `lib/modules/library/pages/GamePage.svelte` | can start on a given tab, which the route reads from the address (`/games/<id>/brief?tab=words`); its door leads to the game in the book |
| **Changed** | `lib/modules/play/pages/PlayEntry.svelte` | can also be written in ink on paper |
| **Changed** | `lib/modules/update/pages/UpdateRibbon.svelte`, `widgets/ribbon.ts` | the ribbon is drawn on the page, no longer on a layer above |
| **Changed** | `lib/app/ThresholdOverlay.svelte` | no wipe between two pages of the book, because the page turn is the change |
| **Changed** | `lib/shared/dither/engine.ts` | may draw 60 times a second while a page turns, 30 otherwise |
| **Changed** | `lib/shared/styles/tokens.css` | names for the ink on paper, using colours that exist |
| **Removed** in step 7 | `LibraryPage`, `CoverCard`, `AddGameCard` and their tests; `scenes/codexPage.ts`, `scenes/pageCard.ts`, `pageText.ts` and their tests | the old Library and drawings only it used; its lines of writing move to `OpeningPages` |
| **Moved** in step 7 | `routes/+page.svelte`, `routes/games/[id]/+page.svelte` | into `routes/(book)/` |

`cover.svelte.ts` and `WideCover.svelte` stay: the Brief page uses them.

### The steps

Each step is one or more commits, ends with every check of the `verify` skill that can run, and has
its docs in the same commits (Rule 1). Up to step 6 the user sees no difference: the new book is
reachable only at `/dev/book` in a development build. This is the same trick as the fake game.

**First:** merge `main` into this branch, so that the work waiting on Hieu's computer (decision
0041) is in. See "Work that arrives from elsewhere" in part 2.

| # | Step | You can see | Tests | Docs in the same step |
|---|---|---|---|---|
| 1 | **Paper.** `shared/paper`, the ink tokens, `/dev/book` with one flat page | a page, sharp or in dots | a line is painted at the place the page reports; wrapped lines; Vietnamese letters; art in its box; a change repaints only its own box | new `frontend/docs/paper_guidelines.md` and its row in the map; styling (ink on paper) |
| 2 | **The drawn book.** `gl.ts`, `shaders.ts`, `stage.ts`, `still.ts`, `engine.ts` | the book in the night; a slider turns a page; a button "lose the graphics card" | the engine's two speeds; picture lost and restored; no WebGL2 → still; everything freed at the end | **ADR-0042**; dithering guidelines: when WebGL, when `DitherCanvas` |
| 3 | **Stamps.** `layout.ts`, `stamp.ts`, `covers.ts`, `StampPages`, `AddStamp` | 0, 1, 3, 11, 23, 24, 25 and 300 invented games | the table in part 2 as tests; long titles; a cover that is slow, missing or broken; unreadable game; add, busy, refused | library module doc: the stamps, a diagram of loading covers |
| 4 | **Turning.** `turn.ts`, `Book`, `OpeningPages` | wheel, touchpad, keys, page edges, resizing | falls into place; one game per swipe; keys; reduced motion; keeps its place when resized; focus goes only to the open spread | library doc: moving in the book; styling: the new motion "Page turn" |
| 5 | **A game's page.** `GamePages`, `title.ts`, `PlayEntry` on paper | stamp grows into the cover; Play; next game | every state of `PlayEntry` in both looks; next and previous; back to its stamp; long titles; game without cover, without Brief, unreadable | library and play docs |
| 6 | **The ribbon on paper** | the ribbon in `/dev/book`, all its states | the update's tests of today, on paper | update doc |
| 7 | **The switch.** routes, overlay, `GamePage`, `BookPage`; the old Library is removed | the new Library in the app | addresses; no wipe inside the book; back from Play and from the Brief page; import then turn to the new stamp; failed load | architecture, frontend guidelines, library, play, update, backend library (its diagrams name `LibraryPage`), dithering, styling, getting-started, "amended by 0042" in the list of decisions |
| 8 | **Where you left off** (if Hieu says yes, question 3) | the last line you read, on the game's page | saved only for a real game, only when shown; nothing saved → no heading; damaged data | play doc; architecture, part 5 "Where data lives" |
| 9 | **Film and pictures.** `tools/readme`, README, `CHANGELOG.md` | the new README film | none, it is watched | `tools/readme/README.md`, the root README's texts under the film |

**Order.** 1 → 2 → 3 → 4 → 5 → 7 is one chain. 6 can come any time after 2. 8 and 9 come after 7, and
either can be left out without harm to the rest.

### One pull request or several?

**One,** on this branch and this pull request. Steps 1 to 6 change nothing for the user, so merging
them alone would only put unused code on `main`, and step 7 is one change that cannot be halved. The
steps are separate commits, so it can still be reviewed step by step. If "Where you left off" is not
wanted yet, it becomes a small pull request of its own.

---

## 2. What we need to consider

Each point ends in a **decision**, or names the question for Hieu.

### WebGL2 and today's art

- **How do the two live together?** Only the book is drawn by WebGL2, with **one** WebGL canvas in
  the whole app. Everything else stays on `DitherCanvas`. Both use the same dither pattern
  (`bayer.ts`), the same three colours from the tokens (`palette.ts`), whole screen pixels per cell
  (`cells.ts`) and the one drawing loop (`engine.ts`), so they look alike.
- **It needs a new decision record, ADR-0042.** [ADR-0024](../adr/0024-live-dither-and-poster-covers.md)
  turned WebGL down because a dozen small canvases would each need it. That still holds; the book
  is one large canvas. The record also covers the book as the one screen, the paper that is drawn
  from the page, and the new addresses. It amends 0024, 0030 (what stands on a game's page) and
  0037 (the ribbon is no longer a layer of its own).
- **No WebGL2: decision:** `still.ts` draws the open book once, flat, on the processor. The page
  above it is the same. Pages change at once. All words, stamps and buttons work.
- **A slow computer: decision:** WebGL2 may be there but imitated in software. If the frames of the
  first page turn take more than 50 ms on average, the book finishes that turn and changes at once
  from then on, until the app is opened again.
- **The graphics card is lost** (a driver update, sleep): **decision:** show the still book at once,
  so the words never stand on nothing. When the card is back, draw the pages again and go on.
- **Leaving the book** for Play or the Brief page frees all its pictures and its WebGL, so Play has
  the graphics card to itself.
- **At rest nothing is drawn.** Only the opening has twinkling stars (30 times a second, as today).

### What the app has today: where it goes

Nothing on the left may disappear without a line here.

| Today | In the book |
|---|---|
| Title "The codex that knows the story" | the same, in the sky of the opening |
| "Your library" and "3 games · 2 with a Brief" | "Your library, 3 games", as in the prototype |
| The Vietnamese line in gold on the opening | the same. It no longer writes itself again and again while you point at it; the page's light still follows the pointer |
| Status "Brief ready" | said no longer: it is the normal case, and the game's page shows "39 people, 81 words" |
| Status "No Brief yet" | on the game's page, where the counts would stand, and in the stamp's name for a screen reader |
| Status "Cannot read", with the reason | the stamp's place has no picture but the words "Cannot read", its name below. Its page shows the reason in full and, as today, no Play |
| Progress bar, always at 0 % | gone until there is progress to show (ADR-0021) |
| Add a game: busy | the + turns faint, the name says "Adding…", more clicks do nothing |
| Add a game: refused | the reason in ink at the top of the right page, level with "30 games", until the next try. A stamp is too narrow for a sentence |
| A new game | the book turns to its stamp and lifts it once, so you see where it went |
| The first loading fails | the reason stands under the title in the sky, and the book does not open |
| Loading again fails after an import | the stamps stay, the reason stands where a refusal does |
| Empty library | the opening says "No games yet"; the next spread has "Add a game" and three empty places |
| The update's ribbon | on the right page of the opening, hanging from the paper's edge. While it is there the Vietnamese line is in ink |
| Later, the download, a failure | words on the same page beside the ribbon |
| A cover with its gold | on a stamp without gold; pointed at, its gold lights up. The big cover keeps it |
| A game without a cover | the crest, on a stamp like any other. It gets its gold only while pointed at |
| Cover editor | unchanged, on the Brief page under Notes |
| Its "Pixel size", fine or bold | it only changes the small cards on the shelf. In the book every dot has one size, so it would do nothing. **Remove it from the editor** and keep the value in the file, so Rust does not change (question 6) |
| Wide cover, four tabs, Find | unchanged, on the Brief page |
| The door | unchanged on the Brief page and in Play. In the book the ink arrow "All games" does its work |
| Play, whether the Vietnamese is ready, which card | on the game's page in the book (next point) |

### A game's page: where the rest goes

The prototype shows cover, facts, Play and where you left off. People, Words, Story, Notes and Find
have no place there. **Proposal (question 1):**

- The line "39 people, 81 words" becomes **"39 people, 81 words, the story, notes"**, and each part
  is a link in ink. It opens the Brief page at that tab, with the tabs right under the title bar;
  the wide cover is above, one scroll up. Nothing new is put on the paper.
- The Brief page is today's page as it is, Play included. Its door leads back to the game's page.
- *Why not put the tabs on paper too?* The sky of people needs a night behind it and about 560 px
  of height, the words are a list of hundreds, and Hieu asked for tabs instead of long pages.
  Redrawing it all would double the work. It can still be done later, tab by tab.
- *What it costs:* Play stands on both pages. That is harmless, and it keeps "Update the game's
  text" under Notes working without change.

**Play on paper (question 2).** The prototype has a gold plate with the word Play. The app has the
gold console Hieu chose earlier, which lies on night blue; gold on this paper is hard to see
without a dark ground. **Recommended: the plate, as in the prototype.** Below it stands one quiet
line in ink: "Vietnamese ready, UGREEN 25854 with sound". Anything that needs you (no Vietnamese
yet, no card found, which one is it, what did you name the hero) stands in the same place as today,
in ink. `PlayEntry` keeps all of its behaviour; only its look has two versions.

**Going from game to game** must not search for the card and read a whole script for each game you
pass. **Decision:** the drawn page shows the plate at once, and Play looks at the card and the script only when
the page has rested for 0.3 s. Until then the plate is there and cannot be pressed.

### "Where you left off"

Nothing saves it today. **Proposal (question 3), the smallest way:** when Play shows a subtitle, it
saves that line for that game: speaker, English as it was read, and the Vietnamese. It is one entry
per game, replaced each time, in the window's local storage beside the hero's name (`settings.ts` in
Play). `Stage` already reports every reading (`onreading`); `PlayPage` only has to listen. Rust and
the game's folder do not change.

- **It never tells more than you have seen:** it only ever holds a line that was already on your
  screen as a subtitle. No line before or after it, no scene, no chapter.
- It belongs to Play, so `PlayEntry` shows it and the Library learns nothing about it.
- Nothing saved: no heading and no empty place. The fake game saves nothing.
- The English may hold a misread letter. This is accepted; the exact English would need a change in
  Rust.
- It is game text, so it stays on this computer, like Play's logs.

### Number of games, names and covers

Stamps per page follow the prototype's rules (`sized` in its source). "Things" counts the games and
"Add a game". Windows in between get 3 × 3 or 4 × 2 when there are many.

| Window | 1 to 4 things | 5 to 12 | More |
|---|---|---|---|
| 2560 × 1396 | 2 × 1 | 3 × 2 | 4 × 3, so 24 on the open book |
| 1280 × 760 | 2 × 1 | 3 × 2 | 3 × 2, so 12 |
| 960 × 600 (smallest) | 2 × 1 | 2 × 2 | 2 × 2, so 8 |

At 2560 × 1396 this gives:

| Games | Spreads of stamps |
|---|---|
| 0 | 1: "Add a game" and three empty places |
| 1 to 23 | 1: "Add a game" is the last |
| 24 | 2: the second holds only "Add a game" |
| 25 | 2: game 25, then "Add a game" |
| 300 | 13 |

- **Hundreds of games: decision:** only the open spread, its two neighbours, and the open game with
  its two neighbours are kept as pictures. Covers are fetched for the same spreads, at most 4 at a
  time, and at most 96 are remembered. A cover that is not there yet is an empty stamp and appears in
  its place. Home and End go to the first and last spread. Finding a game by name is for later.
- **Long names under a stamp: decision:** one line, cut with "…". The full name is on the game's page
  and is what a screen reader says. If two games would be cut to the same words, the part after the
  colon is shown instead. The size never shrinks.
- **Long titles on a game's page: decision:** split at the colon like today, 72 px, or 40 px when it
  would take more than two lines.
- **Real covers** are less simple than the invented ones: busy, bright, or white. A stamp is about
  80 to 120 cells wide. A picture is made smaller smoothly first and dithered after, as in the
  prototype. Hieu looks at the real ones (part 4); they never go into the repository.

### Size of the window and Windows scaling

- **Resizing: decision:** while the window is dragged the book stays as it is and is cut off or has
  night around it; 0.2 s after the last change it is drawn anew. It stays at the same **game**, not
  the same page number, because the number of stamps changes. The prototype forgets the open game.
- **Scaling:** a cell is always 2 real screen pixels, also at 125, 150 and 175 %. When the scaling
  changes (another monitor), everything is painted again, as today.
- **The smallest window:** headings are 40 and 22 px there, as in the prototype. If a game's page is
  too short, "Where you left off" goes first, then the lines of Play wrap closer. Title, Play and
  a problem's text always show.
- **The opening's four lines** have a size that follows the page (34 px at 1280, 68 px at 2560).
  They are part of the picture, not a fourth font size. In windows of 1700 px and wider they stay in
  dots, like the prototype; the words are still there for a screen reader.

### The words on the paper

- **Exactly over each other: decision:** the painter reads the place of every line from the page and
  draws on its baseline. The browser and the painter use the same font files. The limit is half a
  pixel, and `tools/book/check.mjs` measures it (part 4).
- **Fonts must be there first,** Vietnamese letters included. Until then the pages are blank, as
  the opening image is today.
- **Weight on paper is 700,** as in the prototype, because thin strokes break up into dots. This is a new line in
  the styling guide, not a new font.
- **Colours on paper** (contrast against the paper): ink `--night-000` 6.3 to 1; quiet ink
  `--field-700` 4.9 to 1. Orange `--warn` has 1.4 to 1, so a problem on paper is written in ink and
  starts with plain words. Gold is only used as a surface with dark words on it, and for the one
  Vietnamese line of the opening, which Hieu approved and which carries no information.
- **One gold thing:** the Vietnamese line or the ribbon on the opening; the stamp you point at on
  the stamps; Play on a game's page. An uploaded cover is exempt, as today.

### Keyboard, screen reader, reduced motion

| Key | Does |
|---|---|
| ↓ → Page Down / ↑ ← Page Up | next / previous spread, or game |
| Home, End | first and last spread of stamps |
| Tab | through the stamps of the open spread only, then "Next page" |
| Enter on a stamp | opens it (it is a link) |
| Esc | from a game back to its stamp |

- **Focus is always visible:** on paper the ring is ink, 2 px, because gold does not show there. A
  stamp reached with the keyboard also lifts and lights up like one pointed at.
- **Focus follows the page:** opening a game moves it to the game's title, going back to its stamp.
  Hidden pages cannot be reached.
- **The page's edges** can be clicked in the prototype but are not buttons. They become real ones,
  "Next page" and "Previous page", seen only when focused.
- **Screen reader:** stamps are a list of links; the drawing is hidden from it; after a turn it hears
  "Page 2 of 3, 6 games".
- **Reduced motion: decision:** no bending and no growing. The page changes at once and the stars
  stand still. A half-turned page is never shown, also while scrolling.

### Scrolling

- The layout's scroll box (`.content`) and its eased wheel stay for all other pages. **Decision:** the
  book has its own scroll box inside, exactly as high as the window, as in the prototype. The eased
  wheel already leaves inner scroll boxes alone, so the two do not add up. The book's own
  following and falling into place is its easing.
- The layout gives focus to `.content` after each change of address. The book takes it back in its
  own `afterNavigate`, the way the frontend guidelines describe.
- **Touchpads** send many small steps and go on after the fingers are gone. One swipe turns one game: a new
  turn needs 0.14 s of quiet first. Ctrl + wheel still zooms; the prototype swallows it.
- **No scroll bar on the book,** as in the prototype.

### Going back to the right place

- **All games or Esc:** to the spread that holds the game, and the cover shrinks into its stamp.
- **Leave from Play, or the door of the Brief page:** the book is simply open at that game, without
  turning there. The usual wipe covers the change.
- **"Blue Codex" in the title bar:** the opening when the app has just started; later the stamps, at
  the last game you had open.
- **Back in Windows** (mouse button, Alt + ←) works, because every game has an address. Going from
  game to game with the wheel replaces the address, so Back does not run through 30 games.

### A lifted stamp and its neighbours

In the prototype a lifted stamp covers part of the name above it (visible in
[stamps.jpg](stamps.jpg)). **Decision:** it grows by about 7 % instead of
10 %, which is what fits between the name above and its own name below, so both stay readable. This is the one place where the look differs
from the prototype on purpose, apart from the words lying exactly.

### The README's film and pictures

- `tools/readme/film.mjs` waits for three cards (`a.card`), moves over the old opening image, scrolls
  the shelf and clicks a card. **All of that must be rewritten:** open the book, point at a stamp,
  open the game, go to the people, back, Play.
- `tools/readme/sample.js` (the invented games) gets a few more, so the page of stamps is not empty.
- Out of date and to be made again: `docs/media/walkthrough.mp4` and `walkthrough.webp`, and the
  texts around the film in the root README. `art.mjs` draws the banner and the three small pictures
  with other scenes (`book`, `bookCutout`), so those stay right.
- The film needs a computer with a graphics card, or the page turn stutters in it. It is made on
  Hieu's computer.

### Privacy

The repository is public. Pictures, tests, `/dev/book` and the film use invented games only. Today's
`LibraryPage.test.ts` names a real game (only its title); it goes with the file and its successor
uses an invented one. Real covers are looked at on Hieu's computer and never sent anywhere.

### Work that arrives from elsewhere

Finished work on Hieu's computer will reach `main` on its own. It touches `GamePage.svelte` and its
test, `frontend/docs/modules/library.md`, `styling_guidelines.md` and `docs/architecture.md`, and it
has decision number 0041. So this work takes **0042**, merges `main` in before step 1 and again before
step 7, and changes `GamePage.svelte` as little as possible. In a conflict there, the other work wins
and ours is put on top.

### Not in this plan

Finding a game by name is for later, when there is a better idea for it.

### Risks

| Risk | What we do |
|---|---|
| The page turn stutters on the real computer | measured in step 2, before anything is built on it. If it cannot be made smooth, stop and ask Hieu |
| Real covers look muddy as small stamps | shown to Hieu in step 3 with a development build, not at the end |
| The Windows web view behaves differently from Chromium here | `/dev/book` is opened in the real app at steps 2, 4 and 7 |
| The change is large | the old Library stays until step 7. Undoing step 7 brings it back |

---

## 3. How we review it

The reviewer goes through the commits in the order of the steps, not through the whole change at
once. For each step, in this order:

1. **Does it do what the step says,** and still nothing for the user before step 7?
2. **Does it look like the prototype?** Pictures side by side (part 4). Only the differences named in
   this plan are allowed.
3. **Is everything where it belongs?** The Library does not know Play or the update; `shared/` knows
   no module; routes only put things together.
4. **Do the docs say what the code does?** (Rule 1.) Read them against the final code.
5. **Do the tests prove it?** A test that would still pass with the behaviour broken does not count.
6. **Nothing personal, nothing real.** No game text, no real cover, no path or name of a person.

| Step | Look hardest at |
|---|---|
| 1 Paper | words and dots exactly over each other, Vietnamese accents, wrapped lines |
| 2 Drawn book | graphics memory is freed; a lost graphics card; no WebGL2; ADR-0042 is clear to someone who does not know WebGL |
| 3 Stamps | 24 and 25 games; every row of "What the app has today" that concerns the shelf |
| 4 Turning | touchpad, reduced motion, focus never on a hidden page |
| 5 A game's page | every state of Play's lines in ink; passing 10 games quickly does not start 10 searches for the card |
| 6 Ribbon | all states: offered, later, downloading, failed |
| 7 The switch | nothing refers to the removed files; back from Play; all diagrams in the docs |
| 8 Left off | only lines already shown; nothing from the fake game |
| 9 Film | invented games only; the texts in the README fit the film |

**It is refused when** any of these is true:

- a check fails, or was skipped, weakened or worked around;
- something the app has today is gone without a line in this plan;
- particles, a box lying on the book, a fourth font size or an ornament without a meaning;
- two gold things on a screen;
- a sharp word lies more than half a pixel off its drawn one;
- a module reaches into another module's `widgets/` or `pages/`, or a colour is written in a component;
- a doc or diagram still describes the old Library, or ADR-0042 is missing;
- anything from a real game or a person is in the change;
- a limit in part 4 is missed, unless Hieu has accepted it.

Hieu alone says when it is merged (ADR-0038).

---

## 4. How we validate the result

### Automated checks

The `verify` skill, from the root of the repository:

```bash
npm test
```

```bash
npm run check
```

```bash
cargo clippy --manifest-path backend/Cargo.toml --workspace --all-targets --features blue-codex-app/setup
```

Then its two searches for wrong imports and colours, and reading the docs again. GitHub runs the
tests and checks on Windows for every push to the pull request. The tests have no real page layout
and no graphics card, so they check sums, states and buttons. They cannot see the picture. That is
what the next two parts are for.

### Pictures beside the prototype

`tools/book/check.mjs` (new, step 1; it uses the Chrome helper of `tools/readme`, so no new
package) opens `/dev/book` and the prototype with the same invented games, stops the stars, and
takes both pictures:

| | 2560 × 1396 | 1280 × 760 | 960 × 600 | 1463 × 798 at 175 % |
|---|---|---|---|---|
| Opening | ✓ | ✓ | ✓ | |
| Stamps, 30 games | ✓ | ✓ | ✓ | ✓ |
| Stamps, 1 game | ✓ | ✓ | | |
| A stamp pointed at | ✓ | ✓ | | |
| Page half turned | ✓ | ✓ | | |
| Stamp half grown | | ✓ | | |
| A game's page | ✓ | ✓ | ✓ | ✓ |

- **Stamps, cover and the book's edges** are at the same place, at most 1 cell (2 screen pixels) off.
- **The rest is looked at,** side by side, against the short list of agreed differences: exact words, the
  lift, the links in the facts line, Play's line.
- **Words:** for every line on the page the script compares the painted baseline and left edge with
  the page's own. At most 0.5 px apart, at 100 and 175 %.
- **Without WebGL2** and **after a lost graphics card** it takes the stamps and a game's page once more:
  all words readable, all buttons there.

The pictures of invented games go into the pull request, for Hieu to look at.

### Limits

`/dev/book` gets a button **Measure**: it turns 20 pages, opens and closes 10 games, and shows the
numbers. The limits hold for Hieu's computer at 2560 × 1396, in the installed web view, with 300
invented games.

| What | Limit | How |
|---|---|---|
| Turning a page | 95 of 100 frames within 17 ms, none above 50 ms | Measure |
| Drawing a new spread | no stop longer than 50 ms | Measure (it asks the browser for long tasks) |
| The page's pictures in graphics memory | at most 40 MB, the same after 100 turns as after 10 | Measure: `gl.ts` counts what it makes and frees. Expected: about 9 MB |
| Ordinary memory of the window | at most 20 MB more after 100 turns | Edge's memory tool in the development build |
| At rest on the stamps | no frame is drawn | Measure counts frames for 5 s |
| Start of the app | first full picture at most 0.2 s later than today | measured in step 2 for the old Library, in step 7 for the new, five starts each |
| Loading 24 covers | all shown within 1 s | Measure, in the app with real covers |

Numbers from this cloud computer do not count: it has no graphics card.

### By hand, in the real app on Windows

For Hieu, about ten minutes:

- [ ] Start the app. The book lies in the night, the title above it.
- [ ] Scroll slowly with the wheel. The book opens, the page turns, and it falls into place.
- [ ] The same with a touchpad, if you have one.
- [ ] Look at the moment a page comes to rest. The words get sharp and do not jump.
- [ ] Look at your real covers as stamps. Is each game easy to recognise?
- [ ] Point at a stamp, then click it. It grows into the cover.
- [ ] Scroll on a game's page. The next game comes, one for each notch.
- [ ] Open the people, the words, the story and the notes. The door brings you back to the game.
- [ ] Press Play with the capture card connected. Leave. You are at the same game.
- [ ] Take the card out and open a game. The page says so, and you can read it.
- [ ] Press Esc. The cover goes back into its stamp.
- [ ] Add a game. The book turns to it. Add the same folder again: the reason is on the page.
- [ ] Make the window as small as it goes, then as large as it goes. Nothing is cut off.
- [ ] Use only the keyboard for a minute. You always see where you are.
- [ ] Turn off "Animation effects" in Windows (Settings → Accessibility → Visual effects). Pages change at once.
- [ ] Let the computer sleep and wake up with the Library open. The book is still there.

It is done when all checks on GitHub are green, the limits hold, this list is ticked, and Hieu says so.

**What a cloud session cannot check:** the real app, real covers, the capture card, how smooth a turn
is with a graphics card, and the README film. All of that needs Hieu's computer.

---

## Questions for Hieu

The most important first. Each has the answer I recommend, and the plan is written for it.

1. **Where do People, Words, Story and Notes go?** *Recommended:* they stay on today's page, one click
   from the game's page in the book: "39 people, 81 words, the story, notes" are links.
2. **How does Play look on the paper?** *Recommended:* the gold plate of the prototype, with one quiet
   line below for the Vietnamese and the card. The gold console stays on the night-blue page.
3. **Do you want "Where you left off" now?** *Recommended:* yes, as the last step: only the last
   subtitle you saw in that game, kept on your computer.
4. **May the shelf's "Brief ready" go, with "No Brief yet" said only on the game's page?**
   *Recommended:* yes, so a stamp has only its name.
5. **With 175 % Windows scaling you would see 12 stamps on the open book, not 24. Is that fine?**
   *Recommended:* yes. More stamps would make pictures and names too small.
6. **May "Pixel size" (Fine or Bold) go from the cover editor?** *Recommended:* yes. In the book all
   dots have one size, so it would do nothing.
