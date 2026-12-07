# Eval — the blind translator test (frontend)

## Overview

The Model test screen (`/eval`): runs the 30-line fixture through each chosen
translator, then lets the user judge the outputs **blind** (labels A, B, C,
never model names), and finally shows a results table per model. The Rust
side is `backend/crates/blue-codex-core/src/eval` (see `backend/docs/modules/eval.md`).

## Structure

```
lib/modules/eval/
├─ api.ts                 runEval, listEvalRuns, getJudging, saveRating, evalRunning,
│                         evalSummary, onEvalProgress, onEvalDone; types EvalProgress,
│                         EvalDone, EvalRunInfo, LineKind, Score, LabelRating,
│                         JudgeOutput, JudgeItem, ModelSummary
├─ index.ts               re-exports api.ts (used by models: evalRunning)
├─ widgets/
│  ├─ RunPanel.svelte     pick translators, start a run, progress, past runs
│  ├─ JudgeLine.svelte    one line: context, outputs by label, score 0–3, best pick
│  ├─ JudgeLine.test.ts
│  └─ Results.svelte      per-model average score, wins, failures, timings
└─ pages/
   ├─ EvalPage.svelte     run → judge → results; listens to eval-progress / eval-done
   ├─ EvalPage.test.ts
   └─ index.ts
```

## Notes

- **Blindness is a rule:** the judging UI must never receive or show model
  ids. Labels are mapped back to models only in Rust, for the results.
- Scores: 0 failed or missing, 1 wrong meaning, 2 understandable, 3 natural
  and right tone. Each rating is saved as soon as it is given.
- The fixture is personal data (`%APPDATA%\dev.hieu.bluecodex\eval\`): never
  put its lines in tests, docs or commits. Tests use made-up lines.
