<script lang="ts">
  import { onMount } from 'svelte';
  import { errorText } from '$lib/shared/api';
  import { listModels, setTranslator, type ModelStatus } from '$lib/modules/models';
  import {
    evalRunning,
    evalSummary,
    getJudging,
    listEvalRuns,
    onEvalDone,
    onEvalProgress,
    runEval,
    type EvalDone,
    type EvalProgress,
    type EvalRunInfo,
    type JudgeItem,
    type ModelSummary,
  } from '../api';
  import JudgeLine from '../widgets/JudgeLine.svelte';
  import Results from '../widgets/Results.svelte';
  import RunPanel from '../widgets/RunPanel.svelte';

  type View =
    | { kind: 'run' }
    | { kind: 'judge'; runId: string; items: JudgeItem[]; index: number }
    | { kind: 'results'; runId: string; rows: ModelSummary[] };

  let view = $state<View>({ kind: 'run' });
  let models = $state<ModelStatus[]>([]);
  let runs = $state<EvalRunInfo[]>([]);
  let error = $state<string | null>(null);
  let busy = $state(false);

  // The run in progress. A run found already going when the page opened has
  // no id and no model list here: its models show as their progress arrives.
  let running = $state<{ id: string | null; models: string[]; started: number } | null>(null);
  let progress = $state<Record<string, EvalProgress>>({});
  let current = $state<string | null>(null);
  let now = $state(Date.now());

  const translators = $derived(models.filter((m) => m.roles.includes('translator')));

  async function attempt(action: () => Promise<void>) {
    error = null;
    try {
      await action();
    } catch (e) {
      error = errorText(e);
    }
  }

  async function refresh() {
    [models, runs] = await Promise.all([listModels(), listEvalRuns()]);
  }

  const start = (ids: string[]) =>
    attempt(async () => {
      progress = {};
      current = null;
      const id = await runEval(ids);
      running = { id, models: ids, started: Date.now() };
      now = Date.now();
      // A run whose models are all missing can end before runEval resolves.
      const early = finished.get(id);
      if (early) finish(early);
    });

  // `eval-done` events not matched to the run on screen yet.
  const finished = new Map<string, EvalDone>();

  const runningModels = $derived(
    running ? (running.models.length > 0 ? running.models : Object.keys(progress)) : null,
  );

  function finish(d: EvalDone) {
    if (running?.id !== d.run_id && !(running && running.id === null)) {
      finished.set(d.run_id, d);
      return;
    }
    finished.delete(d.run_id);
    running = null;
    if (d.error) error = d.error;
    else openJudging(d.run_id);
  }

  const openJudging = (runId: string) =>
    attempt(async () => {
      const items = await getJudging(runId);
      const first = items.findIndex((i) => i.rating === null);
      if (items.length === 0 || first === -1) return openResults(runId);
      view = { kind: 'judge', runId, items, index: first };
    });

  const openResults = (runId: string) =>
    attempt(async () => {
      const [rows, list] = await Promise.all([evalSummary(runId), listModels()]);
      models = list;
      view = { kind: 'results', runId, rows };
    });

  const openRun = (run: EvalRunInfo) => (run.judged < run.lines ? openJudging(run.id) : openResults(run.id));

  async function step(by: 1 | -1) {
    if (view.kind !== 'judge') return;
    const { runId, index } = view;
    if (by === 1 && index + 1 >= view.items.length) return openResults(runId);
    await attempt(async () => {
      // Reload so a line visited again shows its saved rating.
      const items = await getJudging(runId);
      view = { kind: 'judge', runId, items, index: index + by };
    });
  }

  const useTranslator = (id: string) =>
    attempt(async () => {
      busy = true;
      try {
        await setTranslator(id);
        models = await listModels();
      } finally {
        busy = false;
      }
    });

  function backToRun() {
    view = { kind: 'run' };
    attempt(refresh);
  }

  onMount(() => {
    const unlisten: (() => void)[] = [];
    let gone = false;
    const keep = (u: () => void) => (gone ? u() : unlisten.push(u));
    onEvalProgress((p) => {
      progress[p.model_id] = p;
      current = p.model_id;
    }).then(keep);
    onEvalDone(finish).then(keep);
    attempt(refresh);
    // A test started before this page opened (it runs on in the background).
    attempt(async () => {
      if ((await evalRunning()) && !running) {
        running = { id: null, models: [], started: Date.now() };
        now = Date.now();
      }
    });
    const tick = setInterval(() => {
      if (running) now = Date.now();
    }, 1000);
    return () => {
      gone = true;
      clearInterval(tick);
      unlisten.forEach((u) => u());
    };
  });

  const judged = $derived(view.kind === 'judge' ? view.index : 0);
</script>

<main class="page">
  {#if view.kind === 'run'}
    <header class="head">
      <span class="bc-label">Settings / Model test</span>
      <h1>Model test</h1>
      <p class="lede">
        Each translator reads the same 30 lines from the Prologue to Chapter 2. You score them side by side, blind,
        and keep the best one.
      </p>
    </header>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <RunPanel
      models={translators}
      {runs}
      running={runningModels}
      {progress}
      {current}
      elapsedMs={running ? now - running.started : 0}
      onrun={start}
      onopen={openRun}
    />
  {:else if view.kind === 'judge'}
    {@const item = view.items[view.index]}
    <header class="head">
      <div class="row">
        <span class="bc-label">Model test / Judge blind</span>
        <button class="bc-btn bc-btn--ghost" type="button" onclick={backToRun}>Leave</button>
      </div>
      <h1>Line <b class="count">{view.index + 1}</b><span class="of">/ {view.items.length}</span></h1>
      <div
        class="bar"
        role="progressbar"
        aria-label="Lines judged"
        aria-valuemin={0}
        aria-valuemax={view.items.length}
        aria-valuenow={judged}
      >
        <b style:width="{(judged * 100) / view.items.length}%"></b>
      </div>
    </header>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#key item.line_id}
      <JudgeLine
        runId={view.runId}
        {item}
        position={view.index + 1}
        total={view.items.length}
        onnext={() => step(1)}
        onprev={() => step(-1)}
      />
    {/key}
  {:else}
    <header class="head">
      <div class="row">
        <span class="bc-label">Model test / Results</span>
        <button class="bc-btn bc-btn--ghost" type="button" onclick={backToRun}>Back to the test</button>
      </div>
      <h1>Results</h1>
      <p class="lede">Now you can see which model wrote what. Pick the one Blue Codex should translate with.</p>
    </header>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <Results rows={view.rows} {models} {busy} onuse={useTranslator} />
  {/if}
</main>

<style>
  .page { max-width: 1120px; margin: 0 auto; padding: var(--space-12) var(--space-6) var(--space-24); }
  .head { display: flex; flex-direction: column; gap: var(--space-3); margin-bottom: var(--space-8); }
  .row { display: flex; justify-content: space-between; align-items: center; gap: var(--space-4); }
  .row .bc-btn { min-height: 32px; font-size: 13px; }
  h1 { margin: 0; font-family: var(--font-display); font-weight: 400; font-size: 56px; line-height: 1; letter-spacing: -0.015em; }
  .count { font-weight: 400; }
  .of { margin-left: 0.2em; color: var(--ink-faint); }
  .lede { margin: 0; color: var(--ink-muted); max-width: 60ch; }
  .bar { height: 4px; margin-top: var(--space-2); background: var(--night-300); border-radius: var(--radius-full); overflow: hidden; }
  .bar b { display: block; height: 100%; background: var(--lapis); transition: width var(--dur-hover) var(--ease-out); }
  .error { margin: 0 0 var(--space-6); font-size: 13px; color: var(--warn); overflow-wrap: anywhere; }
</style>
