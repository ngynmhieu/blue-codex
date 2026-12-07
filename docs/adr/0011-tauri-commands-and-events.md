# ADR-0011: The UI talks to Rust through Tauri commands and events

- **Status:** Accepted (built)
- **Date:** 2026-12-06
- **Deciders:** Claude (builder's call)

## Context

The PC screens and the Rust backend run in the same app. Long jobs
(downloads, the model test, later Prepare) need progress updates.

## Decision

- Actions are `#[tauri::command]` functions called with `invoke`. They return
  `Result<T, String>`, where the error is a sentence the UI shows as is.
- Progress and completion are Tauri events (`model-download`,
  `eval-progress`, `eval-done`). Fast streams such as download progress are
  rate-limited to about 5 per second plus a final one.
- Payloads are serde structs with snake_case fields, mirrored by TypeScript
  types in the module's `api.ts`.
- The **phone** is the exception: it is a separate device, so it uses an
  HTTP server on the LAN (ADR-0013).

## Alternatives considered

- **A local HTTP API + Server-Sent Events for the PC screens** — more moving
  parts and a port to secure, with no benefit inside one app.

## Consequences

- Each new command is registered in `backend/crates/blue-codex-app/src/lib.rs` and wrapped in
  the frontend `api.ts`; the architecture doc lists the contract.
- Type drift between Rust and TypeScript is caught by tests, not by codegen;
  revisit (e.g. `specta`) if the command list grows large.
