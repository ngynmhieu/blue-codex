# ADR-0005: One model on the GPU, owned by the ModelRunner

- **Status:** Superseded by ADR-0020 (no translation model in the app; removed 2026-12-11)
- **Date:** 2026-12-06
- **Deciders:** Claude (builder's call), approved by Hieu

## Context

The GPU has 16 GB of VRAM. Qwen3.8-27B at Q3_K_XL takes about 13–14 GB, so
only one large model fits. Prepare uses a knowledge builder and a
translator; Play needs a translator within seconds.

## Decision

- One component, `ModelRunner` (`backend/crates/blue-codex-core/src/models/runner.rs`),
  owns the GPU: it runs at most one `llama-server`. Everything that needs a
  model calls `runner.ensure(config, location)`.
- A `stop` cancels a load in progress. Kills run off the async runtime.
- A Windows Job Object (kill-on-close) ends `llama-server` if the app dies;
  on exit the app waits at most 3 s for a clean stop.
- Work that must not be interrupted (the translator test) sets
  `eval_running`; load/unload are refused meanwhile.
- **Play has priority** (planned): a phone capture pauses Prepare at its next
  chunk boundary, loads the translator, serves the capture, and Prepare
  resumes after a few quiet minutes.
- OCR runs on the CPU to keep VRAM for the language model.

## Alternatives considered

- **Several servers at once** — does not fit in 16 GB.
- **Let each feature start its own server** — races and VRAM exhaustion.

## Consequences

- Model swaps cost seconds (Qwen is healthy in ~15–17 s); fewer swaps is a
  reason to prefer one model for both roles if the test allows (ADR-0007).
- Any new GPU user must go through the runner and respect `eval_running`.
