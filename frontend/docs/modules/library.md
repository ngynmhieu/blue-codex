# Library and the Brief page (frontend)

## Overview

- **Library** (`/`): the hero, then one card per game in the games folder,
  with the size of its Brief (characters, terms, scenes) and an **Open Brief**
  button. A game whose files cannot be read shows "Cannot read" and the
  reason. With no games, the page says which folder to copy a game into.
- **Brief** (`/games/<id>`): read-only view of one game's Brief (ADR-0019).
  - Header: title, the game card, the register ("How to translate", in a gold
    box) and who wrote it.
  - Tabs **Cast**, **Glossary**, **Story**, each with its count.
  - **Find** filters all three at once (names, English, Vietnamese, notes,
    scene titles and summaries); the tab counts show how many match.
  - **Cast:** a card per character with aliases, description, what the story
    reveals and from which scene ("From Partings"), and a table of forms of
    address: to whom, the word for "I", the word for "you", and from which
    scene ("the start" when always).
  - **Glossary:** terms grouped by kind, English beside the Vietnamese.
  - **Story:** each chapter with its "story so far" and its scenes in order,
    with their ids (the ids the Cast's "from" refers to).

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
│  ├─ GameCard.svelte     a game in the Library (+ GameCard.test.ts)
│  ├─ CastList.svelte     characters, arc notes, forms of address
│  ├─ GlossaryList.svelte terms grouped by kind
│  └─ StoryOutline.svelte chapters and scenes
└─ pages/
   ├─ LibraryPage.svelte  route /
   ├─ BriefPage.svelte    route /games/[id] (+ BriefPage.test.ts)
   └─ index.ts
routes/games/[id]/+page.svelte   passes page.params.id to BriefPage
(art is live: the hero and the game card draw the `book` and `gem` scenes with DitherCanvas, see dithering_guidelines.md)
```

## Notes

- Vietnamese renderings use `--font-read` in `--gold-bright` so the choices
  to review stand out from the English.
- Scene ids are shown as titles through the Story's scene list; an id that is
  not in the Story is shown as is.
