---
name: verify
description: Use before saying any Blue Codex change is done, committing, or opening a PR — runs every check for backend and frontend and the manual checks that need the real app.
---

# Verify

Run from the repo root and read the output; report failures as they are.

1. `npm test` — vitest (frontend) then `cargo test` (backend). Expect 0 failed.
2. `npm run check` — svelte-check: 0 errors, 0 warnings.
3. `cargo clippy --manifest-path backend/Cargo.toml --workspace --all-targets` — no
   warnings, and `cargo tree --manifest-path backend/Cargo.toml -p blue-codex-core`
   lists no `tauri` crate (the core stays Tauri-free).
4. Boundaries — both greps print nothing:
   - no module reaches into another module's `widgets/` or `pages/`:
     `grep -rnE "modules/[a-z]+/(widgets|pages)" frontend/src/lib`
     (only `frontend/src/routes` may import `…/pages`);
   - no colour literals in components:
     `grep -rnE "#[0-9a-fA-F]{3,6}" frontend/src --include=*.svelte`.
5. Docs match the code (CLAUDE.md Rule 1) — this check fails the work like a
   failing test:
   - every doc the change touches is updated: module docs, guidelines,
     `docs/architecture.md` (components, commands/events, flows, data), README,
     skills, and the CLAUDE.md map for new docs;
   - new modules, commands, flows or stores have their own doc or section;
   - changed flows or structure have a new or updated Mermaid diagram;
   - a new architectural choice has an ADR in `docs/adr/`;
   - re-read each touched doc against the final code: names, paths and
     behaviour are right.
6. Touched the runner, commands or the UI? Check in the app: `npm run dev`.
   Afterwards make sure no `llama-server` is left running
   (`Get-Process llama-server*` in PowerShell).
7. Touched bundling (`tauri.conf.json`, binaries, models)? `npm run build`
   and check the installer in `backend/target/release/bundle/nsis/`.
8. `git status`: nothing from `data/`, no `*.gguf`, no binaries staged.
