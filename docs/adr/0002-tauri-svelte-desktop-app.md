# ADR-0002: A standalone Tauri 2 + Svelte 5 desktop app

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Hieu

## Context

Blue Codex runs large local models on a 16 GB GPU, so the app itself must be
light. Hieu wanted popular frameworks and something other than the usual
Python + React. The Nocturnal Athenaeum exists but is too big to carry this.

## Decision

A separate repository and a single installable Windows app: **Tauri 2** with
a **Rust** backend and a **SvelteKit SPA (Svelte 5, TypeScript, Vite)**
frontend, shipped as an NSIS installer. No Docker; everything runs as plain
Windows processes.

## Alternatives considered

- **Python (FastAPI) + React** — best AI/OCR libraries and fastest to build,
  but Hieu wants to try something new.
- **Bun + Hono + Svelte** — one language, but weaker image/OCR tools and it
  runs as a browser tab, not an app.
- **Laravel Rust** — public beta (0.1.x) aimed at hosted web apps; revisit
  after 1.0.
- **Inside The Nocturnal Athenaeum** — drags in a large unrelated app.

## Consequences

- Small memory footprint leaves RAM and VRAM for models; Tauri sidecars run
  `llama-server` (ADR-0004).
- Rust is new to Hieu and slower to change; logic is kept in small, tested,
  Tauri-free functions to compensate (ADR-0010).
- SvelteKit runs with `ssr = false` and `adapter-static`; there is no Node
  server at run time.
