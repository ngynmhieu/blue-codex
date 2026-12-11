# Eval — the blind translator test (backend)

## Overview

Runs the fixture through each chosen translator model, stores the outputs,
serves them for blind judging (labels only), saves ratings, and summarises
the results per model. The UI is `frontend/src/lib/modules/eval`.

## Structure

```
blue-codex-core/src/eval/            (logic, no Tauri)
├─ mod.rs        EvalStore (fixture path, runs, ratings under app_data_dir/eval),
│                FIXTURE_FILE = "fft-30.jsonl", AppModelHost (runner + llm for a run)
├─ fixture.rs    EvalLine, LineKind, load_fixture — one JSON object per line
├─ run.rs        run_models: each model in turn, one line per call (with its
│                speaker and listener), timed;
│                EvalRun, EvalOutput, run_stamp / is_run_id
├─ score.rs      blind_order (ChaCha8 seeded by FNV-1a of run+line), judging,
│                rating_from_labels, summarize → ModelSummary

blue-codex-app/src/commands/eval.rs   (Tauri layer)
                 run_eval (spawns the run in the background, EvalRunning guard),
                 list_eval_runs, get_judging, save_rating, eval_summary,
                 eval_running; events `eval-progress`, `eval-done`
```

## Notes

- **Blind:** `judging` returns labels (A, B, C), never model ids; the order
  is stable per line so reloading does not reshuffle.
- One run at a time: `run_eval` sets `AppState.eval_running` (a guard clears
  it), which also blocks load/unload in the models module.
- Ratings are written with `write_atomic` after every change.
- The fixture and runs are personal data in
  `%APPDATA%\dev.hieu.bluecodex\eval\`. Tests build their own lines.
