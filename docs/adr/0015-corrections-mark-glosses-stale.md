# ADR-0015: Corrections are stored as examples and mark glosses stale

- **Status:** Superseded by ADR-0020 (no local translator to learn from examples; how corrections are kept is set in the Phase 2 spec)
- **Date:** 2026-12-06
- **Deciders:** Hieu (corrections stick), Claude (stale marking)

## Context

The user can edit a translation or choose how one character addresses
another. Pre-translated glosses made before that choice may now be wrong.

## Decision

- An edited line is saved as an example in the game's `memory/` and fed to
  later translations of similar lines.
- Choosing a form of address updates that character pair from that point in
  the story on.
- Glosses the change affects are **marked stale**, never silently kept. A
  stale line matched during play is re-translated live; while the GPU is
  idle, a background job re-glosses stale lines in story order.

## Consequences

- Glosses need a version or stale flag and the inputs they depended on.
- Background re-glossing must yield the GPU to Play (ADR-0005).
