# ADR-0004: Local models by default, through a bundled llama-server

- **Status:** Superseded by ADR-0020 (no translation model in the app; removed 2026-12-11)
- **Date:** 2026-12-06
- **Deciders:** Hieu; sidecar details are a builder's call

## Context

Scripts and photos must stay at home; the tool should work offline and cost
nothing per use. The app must not depend on another project (such as the
Athenaeum `models` service) being able to swap models.

## Decision

- The default model path is **local**: Blue Codex bundles llama.cpp's
  `llama-server` (pinned b13026, CUDA 13.5) as a Tauri `externalBin`
  sidecar, with its DLLs as bundle resources, and starts and stops it itself.
- The binaries are fetched by `scripts/fetch-llama-server.ps1`, never
  committed.
- Any **OpenAI-compatible server** can be used instead, by URL; then loading
  is not Blue Codex's job. A cloud provider (Claude API) may be added later
  as an option that is **off by default**.
- All model calls use the OpenAI-compatible chat API.

## Alternatives considered

- **Depend on an external server** (LM Studio, Ollama, the Athenaeum service)
  — another moving part to install and keep running; no control over swaps.
- **Cloud by default** — best quality, but costs money and data leaves home.

## Consequences

- The installer is large (~590 MB, mostly CUDA DLLs); model weights are
  never bundled (ADR-0006).
- A llama.cpp upgrade is a deliberate change: update the pin, re-fetch,
  re-run the real-GPU tests.
