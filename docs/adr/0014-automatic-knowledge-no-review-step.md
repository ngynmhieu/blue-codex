# ADR-0014: Knowledge is built automatically, with no review step

- **Status:** Accepted (planned, Plan 2); amended by ADR-0019 (for FFT the Brief is written by Claude, and an optional correction by Hieu is allowed)
- **Date:** 2026-12-06
- **Deciders:** Hieu (no review step), Claude (annotation approach)

## Context

The user gives one document per game (a wiki script page, subtitles, notes)
and wants to play, not proofread. The local model runs with a 16k context,
so a long script cannot go in one prompt.

## Decision

- Prepare runs without a human review step; results are usable as soon as
  they exist, and the job can pause, resume and run in the background.
- **Structure by annotation:** the cleaned text is numbered by line; the
  model returns annotations pointing at line numbers (groups, dialogue,
  speakers), never a retyped copy. Code builds the ordered script from the
  original text, so the English stays exact for fuzzy matching.
- No assumed document shape: `group_path` has whatever depth the document
  suggests; with no dialogue, the document is background notes only.
- Knowledge (characters and forms of address, terms with one fixed
  rendering, summaries and "story so far") is built map/reduce over groups.
- Pre-translation runs in story order; play can start once the first group
  is glossed.

## Alternatives considered

- **Model retypes the script** — slow and may alter the text.
- **Review screens before play** — an anti-goal.

## Consequences

- Mistakes surface during play and are fixed by corrections (ADR-0015).
- A full first prepare of a long script takes hours: an evening job.
