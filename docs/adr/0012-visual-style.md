# ADR-0012: Night-blue and gold design system with dithered imagery

- **Status:** Accepted (tokens and components built)
- **Date:** 2026-12-06
- **Deciders:** Hieu

## Context

Hieu is a frontend developer who cares a lot about design. An earlier
"manuscript × terminal" direction was rejected for its monospace,
terminal-like structure.

## Decision

- The Blue Codex Design System: night-blue grounds, lapis lines, gold as the
  single accent. Type: Cormorant Garamond (display), Mona Sans (UI,
  condensed capitals), Literata (Vietnamese reading), JetBrains Mono only
  for paths and code.
- Imagery is dithered (8×8 Bayer, three tones: deep blue, lapis, gold);
  generators live in `tools/dither/`.
- Motion: 150 ms hovers, 700 ms reveals; smooth scroll on PC screens only.
- In code: colours only as CSS variables from `tokens.css`; shared `bc-*`
  classes before component CSS. The phone page: native scrolling, large tap
  targets, one-handed use.
- Sources of truth: the Design System and Screens artifacts linked in
  `frontend/docs/styling_guidelines.md`.

## Consequences

- No terminal or monospace look anywhere.
- New colours are new tokens first; reviews grep for colour literals.
