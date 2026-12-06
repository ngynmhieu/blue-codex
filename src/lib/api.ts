// Typed wrappers over the Rust commands in src-tauri/src/commands.rs.
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { open } from '@tauri-apps/plugin-dialog';

export type Role = 'builder' | 'translator';
export type LocationKind = 'file' | 'endpoint' | 'missing';

export interface ModelStatus {
  id: string;
  name: string;
  roles: Role[];
  location: LocationKind;
  /** File path or server URL; null when missing. */
  detail: string | null;
  loaded: boolean;
  is_translator: boolean;
}

export interface DownloadProgress {
  id: string;
  done: number;
  total: number | null;
}

export const listModels = () => invoke<ModelStatus[]>('list_models');
export const setModelFile = (id: string, path: string) => invoke<void>('set_model_file', { id, path });
export const setModelEndpoint = (id: string, url: string | null) =>
  invoke<void>('set_model_endpoint', { id, url });
export const downloadModel = (id: string) => invoke<void>('download_model', { id });
export const loadModel = (id: string) => invoke<void>('load_model', { id });
export const unloadModel = () => invoke<void>('unload_model');
export const setTranslator = (id: string) => invoke<void>('set_translator', { id });

export const onDownloadProgress = (cb: (p: DownloadProgress) => void): Promise<UnlistenFn> =>
  listen<DownloadProgress>('model-download', (e) => cb(e.payload));

// Translator test (src-tauri/src/eval). Model ids stay in Rust until the results:
// judging only sees labels A, B, C.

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

/** Asks for a GGUF file; null when the dialog is cancelled. */
export async function pickGguf(): Promise<string | null> {
  const picked = await open({
    multiple: false,
    directory: false,
    filters: [{ name: 'GGUF model', extensions: ['gguf'] }],
  });
  return typeof picked === 'string' ? picked : null;
}

/** Turns a rejected invoke into the message shown to the user. */
export const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
