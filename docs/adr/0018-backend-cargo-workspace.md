# ADR-0018: The backend is a Cargo workspace: a Tauri-free core and a thin app

- **Status:** Accepted (built)
- **Date:** 2026-12-07
- **Deciders:** Hieu (do it now, while the project is small); Claude (crate split)
- **Supersedes:** the backend layout in ADR-0010 (`src/app`, `src/shared`, `src/modules/<feature>` in one crate)

## Context

After ADR-0010 the backend was one crate with feature folders. The rule "logic
stays free of Tauri" existed only in the docs; nothing stopped a Tauri type
from creeping into the logic. The `modules/` folder level was redundant in
Rust, where every folder is already a module. Larger Rust projects split
into a workspace of crates, and Plans 2 and 3 will add OCR, SQLite and a LAN
server, which makes compile times and boundaries matter more.

## Decision

`backend/` is a Cargo workspace with two crates:

- **`blue-codex-core`** (library): all the logic — `models`, `llm`, `eval`,
  `settings`, `util`. It does not depend on Tauri.
- **`blue-codex-app`** (the Tauri binary): `lib.rs` (`run()`), `state.rs`
  (`AppState`), and `commands/<feature>.rs` (the `#[tauri::command]` fns and
  event payloads). It depends on the core. The Tauri files (`tauri.conf.json`,
  `build.rs`, `capabilities/`, `icons/`, `binaries/`) live in this crate.

Dependency versions and the release profile are declared once in the
workspace `Cargo.toml`; both crates share one `Cargo.lock` and `target/`.

## Alternatives considered

- **Keep one crate** — simpler, but the boundary is only a convention.
- **More crates now** (one per feature) — more manifests and wiring than a
  small project needs; split further if a feature grows large.

## Consequences

- Breaking the boundary is a compile error; `cargo tree -p blue-codex-core`
  shows no Tauri.
- The core builds and tests without the Tauri stack; app-only changes do not
  recompile the core.
- A new feature adds a folder in the core and, if the UI needs it, a
  `commands/<feature>.rs` in the app (the `add-feature` skill).
- Paths moved: the sidecar binaries are in `backend/crates/blue-codex-app/binaries/`,
  and tests reach the repo's `models/` at `../../../models` from a crate.
