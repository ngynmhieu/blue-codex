# ADR-0042: The Library is a book, drawn by the graphics card from a real page

- **Status:** Accepted. Amends ADR-0024 and ADR-0037. Being built
  ([plan](../library-book/plan.md)): until its step 6 the app shows the old Library
- **Date:** 2026-12-30
- **Deciders:** Hieu (the book, its pages of stamps, what stays as it is); Claude (how it is drawn)

## Context

On a wide window the Library left most of the screen empty. Hieu chose a prototype in which it
is an open book as wide as the window, with the games as stamps, and pages that bend when they
turn. Drawing that takes a new picture of about 0.9 million dither cells, 60 times a second.

[ADR-0024](0024-live-dither-and-poster-covers.md) draws all art on the processor, one function
call for each cell, and turned WebGL down because a dozen small canvases would each need it.
Today's opening image, a sixth of that size, already takes about 21 ms a picture.

## Decision

- **The book is drawn with WebGL2,** on one canvas, the only one of its kind in the app. All
  other art stays on `DitherCanvas`. Both use the same pattern, colours, whole screen pixels
  and drawing loop, so they look alike.
- **A page of the book is an ordinary page** with words, links and buttons. The app reads where
  each line of words stands and draws the same words into a picture of the page
  (`shared/paper`). At rest the sharp words lie above it; while the page moves, the picture
  shows them in dots.
- **Without WebGL2, or while the graphics card is lost,** the same page lies on a still picture of
  the book (`still.ts`), which changes at once from spread to spread. There is no second Library.
- **Only the open spread and its two neighbours exist,** so the memory does not grow with the
  number of games.
- **A game's page and Play stay as they are** (Hieu).
- **The opening shows one line of the user's own first game,** named by its id in that game's
  `game.json` (`opening_line`) and read when the app runs: no game's text is in this public repository.
- **The update's ribbon** is drawn on the paper it lies on, no longer on a layer of its own.

## Alternatives considered

- **The browser's own 3D effects:** the paper cannot curve, and the dots tilt with it.
- **The old engine on the processor:** many times too slow for this size.
- **Working out the place of every word by hand,** as the prototype does: its drawn words stood
  1 to 4 px off, and every long name and message would need its own sums.
- **The old shelf for computers without WebGL2:** two Libraries to maintain.

## Consequences

- The app has shader code, about 150 lines, which the tests cannot see: `tools/book/check.mjs`
  looks at it in a browser, and `npm run book` measures it on the real computer.
- `still.ts` has only stars in its night, not the hills and the castle.
- What lies on the paper must be drawn there too (`PaperArt`), not only placed on the page.
