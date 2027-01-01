# ADR-0037: The update is a ribbon on the Library's book

- **Status:** Superseded by [ADR-0043](0043-a-new-version-comes-as-a-comet.md)
- **Date:** 2026-12-29
- **Deciders:** Hieu (chose the ribbon, its place and the wax seal from drafts); Claude (the details)

## Context

The app offered an update as four lines of small text under the opening image
([ADR-0034](0034-updates-from-github-releases.md)). Hieu found it dull and easy to miss, and
asked for fewer words and more of the app's own dithered look.

## Decision

- **A gold ribbon lies on the right page of the open book.** The version is written down it, and
  a wax seal closes it. Pressing the seal starts the update, and the ribbon shows the download.
- **It lies flat within the page** and never stands above the book.
- **Later leaves its tip,** so the update can be found again without opening the app again.
- **The ribbon is the one gold thing** while it is there: the Vietnamese line turns to ink.
- **The update module draws it on its own layer** over the opening image. The Library only has a
  place for it and a switch for its gold line, so neither module knows the other.
- **What is new is no longer shown in the Library.** It stays in `CHANGELOG.md` and on GitHub.

## Alternatives considered

- **The codex writes the news itself,** or **a page corner turns:** drafts that Hieu did not choose.
- **The ribbon inside the `codexPage` scene:** one canvas, but the Library would have to know
  about versions, percentages and Later.

## Consequences

- The layer must keep the opening image's height, cell size and page curve (`pageTop`).
- A second full-width canvas runs while an update is offered, and only then.
