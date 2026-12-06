# ADR-0009: Personal data and binaries stay out of the repo

- **Status:** Accepted (built)
- **Date:** 2026-12-06
- **Deciders:** Hieu

## Context

Game scripts are copyrighted and used for personal play only. The eval
fixture and translations come from them. The repo is on GitHub. The repo
also lives in OneDrive, which should not sync app data.

## Decision

- Everything the app writes goes to the app data dir,
  `%APPDATA%\dev.hieu.bluecodex\` (settings, downloaded models, eval fixture
  and runs; later games). Never the repo.
- `data/` is gitignored for personal working files.
- Specs, plans and the handoff in `docs/superpowers/` are local-only
  (gitignored).
- Model weights and `llama-server` binaries are never committed.
- Tests and docs use made-up lines, never game text.
- Nothing leaves the home network by default; photos are discarded after
  translation unless the user asks to keep them (planned).

## Consequences

- A fresh clone has no data: setup fetches binaries and models, and the eval
  fixture must be placed by hand.
- Reviews check `git status` for `data/`, `*.gguf` and binaries before a
  commit (the `verify` skill).
