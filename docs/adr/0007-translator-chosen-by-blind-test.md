# ADR-0007: The translator is chosen by a blind side-by-side test

- **Status:** Superseded by ADR-0020 (no translation model in the app; removed 2026-12-11)
- **Date:** 2026-12-06
- **Deciders:** Hieu

## Context

There is no reliable public en→vi benchmark for archaic game dialogue,
forms of address and game terms. The choice of translator also decides how
often the GPU must swap models (ADR-0005).

## Decision

Before Prepare and Play are built, run about 30 hand-picked lines through
each candidate (Qwen3.8-27B, Hy-MT3-7B, TranslateGemma-12B) and let Hieu
judge the outputs **blind**: the judging screen only sees labels A, B, C, in
an order that is fixed per line (seeded from the run and line ids). Scores
are 0–3; the results table maps labels back to models with average score,
wins, failures and timings. The winner becomes the translator setting.

## Alternatives considered

- **Pick by reputation or model size** — no evidence for this language pair.
- **Automatic metrics (BLEU, COMET)** — need reference translations we do not
  have, and miss tone.

## Consequences

- Plans 2 and 3 are written after the test, with the chosen model.
- The fixture is personal data: it lives in the app data dir and never in
  the repo, tests or docs (ADR-0009). Only scores and timings may be recorded.
