---
name: add-feature
description: Use when adding a new Blue Codex feature or screen (e.g. Prepare, Play, a new settings page) or a new Tauri command — anything that spans backend/src/modules and frontend/src/lib/modules.
---

# Add a feature module

A feature is one vertical slice with the same name on both sides:
`backend/src/modules/<feature>/` and `frontend/src/lib/modules/<feature>/`.

## 0. Read first

`.claude/CLAUDE.md`, `backend/docs/backend_guidelines.md`,
`frontend/docs/frontend_guidelines.md`, `frontend/docs/styling_guidelines.md`,
and the spec section for the feature in `docs/superpowers/specs/`.

## 1. Core

1. Create `backend/src/modules/<feature>/mod.rs` with a `//!` doc line; add
   `pub mod <feature>;` to `backend/src/modules/mod.rs`.
2. Write the logic in plain files (no Tauri types), test-first, with
   `#[cfg(test)]` tests beside it. Use fakes for `Spawner` / `LlmProvider`.
3. Add `commands.rs`: thin `#[tauri::command]` fns returning
   `Result<T, String>`, `Serialize` payloads, `pub const <NAME>_EVENT` for
   events. Need the GPU? Go through `state.runner.ensure`.
4. Register each command in `backend/src/app/mod.rs` (`generate_handler!`). New
   shared state goes in `backend/src/app/state.rs` (`AppState`).

## 2. Frontend

1. `frontend/src/lib/modules/<feature>/api.ts`: typed wrappers
   (`invoke<T>('command', args)`) and the payload types, snake_case fields.
2. `index.ts`: `export * from './api';` (API and types only).
3. `widgets/` for components (+ `X.test.ts` beside each), `pages/<Name>Page.svelte`
   and `pages/index.ts`.
4. Route: `frontend/src/routes/<path>/+page.svelte` that only imports and
   renders the page. Add a Nav entry in `lib/app/Nav.svelte` and the
   `active` case in `routes/+layout.svelte` if it is a top-level section.
5. Other modules are used only through `$lib/modules/<other>`.

## 3. Docs (part of the feature, not an afterthought — CLAUDE.md Rule 1)

Write `backend/docs/modules/<feature>.md` and
`frontend/docs/modules/<feature>.md` (Overview, Structure tree, Notes), and
add them to the map in `.claude/CLAUDE.md`. Add the feature's components,
commands and events to `docs/architecture.md`, and write an ADR in
`docs/adr/` for any new dependency, process, store or module boundary.
Draw a Mermaid diagram of the feature's flow (UI → commands → backend logic
→ events / storage / GPU) in its backend module doc, and update the diagrams
in `docs/architecture.md` if the containers or flows changed. A reader who
never opens the code should understand the feature from these docs alone.

## 4. Done

Run the `verify` skill.
