# ADR-0016: SQLite for app state, a plain folder per game

- **Status:** Accepted (planned, Plans 2 and 3). Amended by ADR-0027: script and translations are stored per sentence
- **Date:** 2026-12-06
- **Deciders:** Claude (builder's call)

## Context

Games must be portable and readable (ADR-0003), while sessions, captures
and job progress need queries and safe concurrent updates.

## Decision

- **SQLite** (`rusqlite`) in the app data dir for games, sessions, captures
  and job progress.
- **One folder per game** in the app data dir:

```
games/<game-id>/
  game.json            title, languages, card, source document name
  source/              the uploaded document
  script/lines.jsonl   ordered lines {id, text, speaker, group_path}
  knowledge/           characters.json, terms.json, summaries.json
  glosses/lines.jsonl  {line_id, vi, model, created}
  memory/edits.jsonl   corrections and address choices
```

- Files are written atomically (`shared::fs::write_atomic`).

## Consequences

- A game can be copied or inspected without the app.
- All of it is personal data and stays out of the repo (ADR-0009).
