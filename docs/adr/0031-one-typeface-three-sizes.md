# ADR-0031: One typeface in three sizes

- **Status:** Accepted. Replaces the "Type" part of ADR-0012. The exception for subtitles is replaced by ADR-0039
- **Date:** 2026-12-26
- **Deciders:** Hieu ("ensure they should be similar to other and remain one style and
  limited of number of font size"); Claude (the sizes)

## Context

ADR-0012 gave each role its own font: a serif for titles, a condensed sans in small
capitals for controls, another serif for Vietnamese, a monospace for paths. On one
page that made four styles and more than ten sizes.

## Decision

- **Cormorant Garamond for everything in the app**, Vietnamese included: `--font`.
- **Three sizes:** 72 px for a page's title (`--text-title`), 40 px for a heading
  (`--text-head`), 22 px for all the rest (`--text`). Difference comes from colour
  and weight, not from a new size. No capitals.
- **Subtitles over the game are the exception.** They keep the look Hieu chose for
  reading on a moving picture: Literata, the name in Cormorant, a mark in Mona Sans.
  `--font-subtitle` and `--font-mark` are used only there.
- JetBrains Mono is removed.

## Alternatives considered

- **Literata for Vietnamese on the pages:** made for reading, but a second serif
  beside the first; Hieu turned it down.
- **More steps between the sizes** (28, 18, 14): every one was used once or twice.

## Consequences

- 22 px is large, because Cormorant is small for its size. Long lines are kept near
  70 letters, and long lists use two columns.
- A text that seems to need a fourth size should first try colour, weight or place.
