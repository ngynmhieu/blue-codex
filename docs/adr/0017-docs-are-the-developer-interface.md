# ADR-0017: The docs are the developer's view of the code

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Hieu

## Context

Agents write most of the code. Hieu does not read it line by line, but reads
the docs, and opens the code only when something is critical and must be
understood exactly. Docs that lag behind the code give a wrong
picture of the app.

## Decision

Documentation is part of every change, with the same weight as tests
(`.claude/CLAUDE.md`, Rule 1):

- Every change that adds or changes behaviour, structure or a decision
  updates the docs it affects, in the same change.
- New modules, screens, commands, pipelines, stores or workflows get their
  own doc or section and a row in the CLAUDE.md documentation map.
- New or changed flows, processes, module dependencies and data shapes get a
  Mermaid diagram (rendered by GitHub, diffable as text).
- Architectural choices get an ADR (ADR-0001).
- Docs explain in words and diagrams for a reader who skips the code, naming
  files and functions so they can be found.
- The `verify` skill treats stale docs as a failed check.

## Alternatives considered

- **Code comments and READMEs updated when convenient** — drift is silent,
  and the reader who skips code is misled.
- **Generated API docs only** — say what exists, not why or how it connects.

## Consequences

- Changes take a little longer and diffs include docs.
- `docs/architecture.md` and the module docs are trusted as the current
  truth; when they disagree with the code, that is a bug to fix.
