# ADR-0001: Record architecture decisions

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Hieu

## Context

Decisions were made in conversation and kept in the spec and handoff under
`docs/superpowers/`, which is now local-only. Agents and future contributors
working from the repo could not see why things are the way they are, and
could undo a settled choice by accident.

## Decision

Keep Architecture Decision Records (Michael Nygard's format) in `docs/adr/`,
one numbered file per decision, indexed in `docs/adr/README.md`. Accepted
records are not rewritten: a changed decision gets a new record, and the old
one is marked "Superseded by ADR-XXXX". `docs/architecture.md` describes the
current system and links to the records.

## Alternatives considered

- **Only the spec** — local-only, long, and mixes goals with decisions.
- **A single "decisions" page** — grows without history; hard to supersede
  one decision cleanly.

## Consequences

- A new architectural choice (new dependency, process, storage, boundary,
  or a reversal) comes with a new ADR in the same change.
- Records hold reasoning only, never game text or personal data.
