# ADR-0042: The Library shows one game, as large as the window

- **Status:** Accepted
- **Date:** 2026-12-30
- **Deciders:** Hieu (chose the look from mockups); Claude (the details)

## Context

The Library was an opening image of a written book over a shelf of cover cards. Few games are
ever there, and one of them is the one being played. The book said nothing about it, and the
covers, the app's most telling pictures, were shown small.

## Decision

- **The page is one full-window picture.** The chosen game's dithered cover, on the right,
  dissolves into a night sky with stars, where its title, its counts and one gold button
  **Open** stand. It fits any window from 960×600 to 3840×2160 without scrolling.
- **Small covers along the bottom choose the game,** with a **+** that adds one. Left and Right
  choose too. The game chosen last is remembered in the window.
- **One canvas draws the night,** stars and cover together (`widgets/night.ts`). Its cell is
  any whole number of device pixels, so the picture has about the same number of rows in every
  window.
- **The mouse is the app's own,** drawn in the same dots, on every page.
- **Not on this page:** a Play button, About the game, search and filters. The game's page has
  them, and few games need no search.

## Alternatives considered

- **Keep the shelf and put the chosen cover in the hero:** two places show one thing, and the
  page scrolls.
- **A Play button here:** Play needs the card and the Vietnamese checked, which the game's page
  already does ([ADR-0030](0030-a-games-page-starts-play.md)).

## Consequences

- The written book (`codexPage`), the page card, the cover cards and the Add a game card are
  gone.
- A frame of the night runs for some 230,000 cells, so the scene only looks arrays up. It must
  stay within 15 ms at 2560×1440.
