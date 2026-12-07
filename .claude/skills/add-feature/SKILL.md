---
name: add-feature
description: Use when adding a new Blue Codex feature or screen (e.g. Prepare, Play, a new settings page) or a new Tauri command — anything that spans backend/src/modules and frontend/src/lib/modules.
---

# Add a feature module

A feature is one vertical slice with the same name on both sides:
`backend/crates/blue-codex-core/src/<feature>/` and `frontend/src/lib/modules/<feature>/`.

## 0. Read first

`.claude/CLAUDE.md`, `backend/docs/backend_guidelines.md`,
`frontend/docs/frontend_guidelines.md`, `frontend/docs/styling_guidelines.md`,
and the spec section for the feature in `docs/superpowers/specs/`.

## 1. Backend core (`backend/crates/blue-codex-core`, no Tauri)

1. Create `src/<feature>/mod.rs` with a `//!` doc line and its `pub use`
   list; add `pub mod <feature>;` to `src/lib.rs`.
2. Write the logic in plain files, test-first, with `#[cfg(test)]` tests
   beside it. Use fakes for `Spawner` / `LlmProvider`. Report progress
   through a callback, never a Tauri type. New dependencies go in the
   workspace `backend/Cargo.toml` (`[workspace.dependencies]`), then
   `name.workspace = true` in the crate.

## 2. Backend app (`backend/crates/blue-codex-app`, the Tauri layer)

1. Add `src/commands/<feature>.rs` and `pub mod <feature>;` in
   `src/commands/mod.rs`: thin `#[tauri::command]` fns returning
   `Result<T, String>`, `Serialize` event payloads, `pub const <NAME>_EVENT`
   for events. Need the GPU? Go through `state.runner.ensure`.
2. Register each command in `src/lib.rs` (`generate_handler!`). New shared
   state goes in `src/state.rs` (`AppState`).

## 3. Frontend

1. `frontend/src/lib/modules/<feature>/api.ts`: typed wrappers
   (`invoke<T>('command', args)`) and the payload types, snake_case fields.
2. `index.ts`: `export * from './api';` (API and types only).
3. `widgets/` for components (+ `X.test.ts` beside each), `pages/<Name>Page.svelte`
   and `pages/index.ts`.
4. Route: `frontend/src/routes/<path>/+page.svelte` that only imports and
   renders the page. Add a Nav entry in `lib/app/Nav.svelte` and the
   `active` case in `routes/+layout.svelte` if it is a top-level section.
5. Other modules are used only through `$lib/modules/<other>`.

## 4. Docs (part of the feature, not an afterthought — CLAUDE.md Rule 1)

Write `backend/docs/modules/<feature>.md` and
`frontend/docs/modules/<feature>.md` (Overview, Structure tree, Notes), and
add them to the map in `.claude/CLAUDE.md`. Add the feature's components,
commands and events to `docs/architecture.md`, and write an ADR in
`docs/adr/` for any new dependency, process, store or module boundary.
Draw a Mermaid diagram of the feature's flow (UI → commands → backend logic
→ events / storage / GPU) in its backend module doc, and update the diagrams
in `docs/architecture.md` if the containers or flows changed. A reader who
never opens the code should understand the feature from these docs alone.

## 5. Done

Run the `verify` skill.
