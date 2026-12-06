# Library, Prepare, Play (frontend)

## Overview

Placeholders for the Phase 1 screens that come after the translator test
(spec: `docs/superpowers/specs/2026-12-06-blue-codex-phase1-design.md`):

- **Library** (`/`): the user's games and their documents.
- **Prepare** (`/prepare`): add a game's script document, build knowledge,
  pre-translate.
- **Play** (`/play`): connect the phone, capture, read translations.

Each has a module folder with only `pages/<Name>Page.svelte` and
`pages/index.ts`. Plans 2 (Prepare) and 3 (Play) will fill them in; follow the
`add-feature` skill and the screens canvas
(https://claude.ai/artifact/HWL9wkXJk7bvYvjjM2u6UT, boards S1–S5).

## Structure

```
lib/modules/library/pages/LibraryPage.svelte
lib/modules/prepare/pages/PreparePage.svelte
lib/modules/play/pages/PlayPage.svelte
```
