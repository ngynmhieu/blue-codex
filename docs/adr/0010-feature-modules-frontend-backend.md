# ADR-0010: Feature modules on both sides, with docs per module

- **Status:** Accepted (built); backend layout superseded by ADR-0018
- **Date:** 2026-12-06
- **Deciders:** Hieu

## Context

After Plan 1 everything sat in `src/` and `src-tauri/src/` with no visible
modular structure, which made the code hard to navigate for people and
agents. The Nocturnal Athenaeum's layout (module docs, feature-first
folders, a public API per module) had worked well.

## Decision

- Top-level folders: `frontend/` (SvelteKit), `backend/` (Rust/Tauri),
  `models/` (configs), `scripts/`, `tools/`, `docs/`.
- **Backend:** `src/app` (wiring and state), `src/shared` (helpers that know
  no feature), `src/modules/<feature>` with plain logic files and a thin
  `commands.rs`.
- **Frontend:** `routes/` stay thin; `lib/app` (shell), `lib/shared`, and
  `lib/modules/<feature>` with `api.ts`, `widgets/`, `pages/`, and an
  `index.ts` public API. Other modules import only through `index.ts`;
  pages are mounted only by routes.
- A feature has the same name on both sides.
- Each top-level folder has `docs/` (a guideline plus one doc per feature);
  `.claude/CLAUDE.md` maps them, and project skills live in
  `.claude/skills/`.
- The root `package.json` is an npm workspace (`frontend`) with the Tauri
  CLI; `npm run dev|test|check|build` run from the root.

## Alternatives considered

- **Layer-first folders** (`components/`, `services/`) — a feature is spread
  across the tree.
- **`src-tauri/` and `core/` names** — `backend/` pairs with `frontend/`.

## Consequences

- New features follow the `add-feature` skill; module dependencies go one
  way (see `backend/docs/backend_guidelines.md`).
- A change that makes a module doc wrong must update the doc.
