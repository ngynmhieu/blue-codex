---
name: add-feature
description: Use when adding a new Blue Codex feature or screen (e.g. Prepare, Play, a new settings page) or a new Tauri command — anything that spans core/src/modules and frontend/src/lib/modules.
---

# Add a feature module

A feature is one vertical slice with the same name on both sides:
`core/src/modules/<feature>/` and `frontend/src/lib/modules/<feature>/`.

## 0. Read first

`.claude/CLAUDE.md`, `core/docs/core_guidelines.md`,
`frontend/docs/frontend_guidelines.md`, `frontend/docs/styling_guidelines.md`,
and the spec section for the feature in `docs/superpowers/specs/`.

## 1. Core

1. Create `core/src/modules/<feature>/mod.rs` with a `//!` doc line; add
   `pub mod <feature>;` to `core/src/modules/mod.rs`.
2. Write the logic in plain files (no Tauri types), test-first, with
   `#[cfg(test)]` tests beside it. Use fakes for `Spawner` / `LlmProvider`.
3. Add `commands.rs`: thin `#[tauri::command]` fns returning
   `Result<T, String>`, `Serialize` payloads, `pub const <NAME>_EVENT` for
   events. Need the GPU? Go through `state.runner.ensure`.
4. Register each command in `core/src/app/mod.rs` (`generate_handler!`). New
   shared state goes in `core/src/app/state.rs` (`AppState`).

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

## 3. Docs

Write `core/docs/modules/<feature>.md` and
`frontend/docs/modules/<feature>.md` (Overview, Structure tree, Notes), and
add them to the map in `.claude/CLAUDE.md`.

## 4. Done

Run the `verify` skill.
