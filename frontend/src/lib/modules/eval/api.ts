// Typed wrappers over backend/crates/blue-codex-app/src/commands/eval.rs. Model ids stay in Rust
// until the results: judging only sees labels A, B, C.
import { invoke, listen, type UnlistenFn } from '$lib/shared/api';

export interface EvalProgress {
  model_id: string;
  done: number;
  total: number;
}

export interface EvalDone {
  run_id: string;
  /** Set when the run could not be saved. */
  error: string | null;
}

export interface EvalRunInfo {
  id: string;
  created: string;
  lines: number;
  judged: number;
}

export type LineKind = 'archaic' | 'address' | 'term';

/** 0 failed or missing, 1 wrong meaning, 2 understandable, 3 natural and right tone. */
export type Score = 0 | 1 | 2 | 3;

export interface LabelRating {
  /** Label (A, B, C) → score. */
  scores: Record<string, Score>;
  best: string | null;
}

export interface JudgeOutput {
  label: string;
  /** Null when the model failed on this line. */
  vi: string | null;
}

export interface JudgeItem {
  line_id: string;
  scene: string;
  kind: LineKind;
  speaker: string;
  listener: string | null;
  en: string;
  scene_summary: string;
  outputs: JudgeOutput[];
  rating: LabelRating | null;
}

export interface ModelSummary {
  model_id: string;
  avg_score: number;
  wins: number;
  failures: number;
  avg_ms: number;
  p90_ms: number;
}

export const runEval = (models: string[]) => invoke<string>('run_eval', { models });
export const listEvalRuns = () => invoke<EvalRunInfo[]>('list_eval_runs');
export const getJudging = (runId: string) => invoke<JudgeItem[]>('get_judging', { runId });
export const saveRating = (runId: string, lineId: string, scores: Record<string, Score>, best: string | null) =>
  invoke<void>('save_rating', { runId, lineId, scores, best });
export const evalRunning = () => invoke<boolean>('eval_running');
export const evalSummary = (runId: string) => invoke<ModelSummary[]>('eval_summary', { runId });

export const onEvalProgress = (cb: (p: EvalProgress) => void): Promise<UnlistenFn> =>
  listen<EvalProgress>('eval-progress', (e) => cb(e.payload));
export const onEvalDone = (cb: (d: EvalDone) => void): Promise<UnlistenFn> =>
  listen<EvalDone>('eval-done', (e) => cb(e.payload));
