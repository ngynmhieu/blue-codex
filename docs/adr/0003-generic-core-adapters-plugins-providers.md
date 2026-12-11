# ADR-0003: Generic core with input adapters, game data and model providers

- **Status:** Accepted (core shape built); its model providers were removed by ADR-0020, and the input adapter is now the capture card (ADR-0022)
- **Date:** 2026-12-06
- **Deciders:** Hieu

## Context

Final Fantasy Tactics is the first game, not the only one. Other games, and
maybe films with subtitles, should follow without rewrites.

## Decision

- **Input adapters** turn an input into a request for the core ("image for
  game X"). Phase 1 has one: the phone page (ADR-0013).
- **The core** has two pipelines, Prepare and Play, and knows nothing
  game-specific.
- **A game is data:** a folder (`game.json`, script, knowledge, glosses,
  memory), never code (ADR-0016).
- **Providers sit behind small traits** (`LlmProvider::chat`, later
  `OcrProvider::read`) and are chosen by config. **A model is data:** a JSON
  file in `models/`.

## Alternatives considered

- **One FFT-specific script** — fastest demo, thrown away at the next game.

## Consequences

- Adding a game or a model needs no code changes (success criterion 5).
- Prompts and pipelines may not assume a document shape (chapters,
  prologue): the model infers structure (ADR-0014).
