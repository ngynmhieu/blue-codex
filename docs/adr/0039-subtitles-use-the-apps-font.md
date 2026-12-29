# ADR-0039: Subtitles use the app's font, and two lines look the same

- **Status:** Accepted. Replaces the exception for subtitles in ADR-0031
- **Date:** 2026-12-29
- **Deciders:** Hieu (chose "Cormorant, larger" from a picture of three versions, and
  the same colours for both lines); Claude (the row height and the smallest size)

## Context

The words of a subtitle were in Literata and the speaker's name in Cormorant Garamond.
Playing the real game, Hieu asked for the app's own font. When two bubbles were open, the
older line was one flat grey-blue, so the name and the words had the same colour.

## Decision

- **Cormorant Garamond 700 for the whole line**, name and words the same size.
  `--font-subtitle` is removed.
- **42 px at the most, 28 px at the least** (Literata had 36 and 24). Cormorant is
  small for its size, so 42 px looks like 36 px did.
- **Rows are 1.15 high** (were 1.32). Two rows need about as much room as before, so
  the older line is not left out more often, and English is not covered.
- **Two lines at once look the same:** gold name, warm white words. Both belong to
  bubbles on the screen. `--subtitle-old` is removed.
- A mark ("No translation yet") stays in Mona Sans: it is the app that speaks.

## Alternatives considered

- **Cormorant at 36 px:** too small and thin over a moving picture.
- **The older line in a faded gold and white:** Hieu preferred no difference.

## Consequences

- The strokes are thinner than Literata's; the shadow matters more on bright scenes.
- Literata stays bundled for the invented games only: the fake game's English and the
  README's film.
