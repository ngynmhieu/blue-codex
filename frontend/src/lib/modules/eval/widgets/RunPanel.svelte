<script lang="ts">
  import type { ModelStatus } from '$lib/modules/models';
  import type { EvalProgress, EvalRunInfo } from '../api';

  let {
    models,
    runs,
    running,
    progress,
    current,
    elapsedMs,
    onrun,
    onopen,
  }: {
    /** Translator models. */
    models: ModelStatus[];
    runs: EvalRunInfo[];
    /** Ids being tested, in order, while a run is going; null otherwise. */
    running: string[] | null;
    progress: Record<string, EvalProgress>;
    /** The model working now. */
    current: string | null;
    elapsedMs: number;
    onrun: (ids: string[]) => void;
    onopen: (run: EvalRunInfo) => void;
  } = $props();

  let chosen = $state<Record<string, boolean>>({});
  const selected = $derived(models.filter((m) => chosen[m.id] ?? true).map((m) => m.id));

  const name = (id: string) => models.find((m) => m.id === id)?.name ?? id;

  const where = (m: ModelStatus): { text: string; state: 'ok' | 'warn' | 'off' } => {
    if (m.location === 'file') return { text: 'On this PC', state: 'off' };
    if (m.location === 'endpoint') return { text: 'Uses a running server', state: 'off' };
    return { text: 'Not found on this PC. Download it in Settings first', state: 'warn' };
  };

  function rowState(id: string): string {
    const p = progress[id];
    if (!p) return 'Waiting';
    if (p.done >= p.total) return 'Done';
    if (p.done === 0) return id === current ? 'Loading the model' : 'Waiting';
    return `${p.done} of ${p.total} lines`;
  }
  const percent = (id: string) => {
    const p = progress[id];
    return p && p.total > 0 ? Math.floor((p.done * 100) / p.total) : 0;
  };

  function clock(ms: number): string {
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  const created = (iso: string) =>
    new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
</script>

{#if running}
  <section class="panel" aria-label="Test in progress">
    <div class="row">
      <span class="bc-label">Translating the test lines</span>
      <span class="meta">{clock(elapsedMs)} so far</span>
    </div>
    <ol class="models">
      {#each running as id (id)}
        <li class="model">
          <div class="row">
            <span class="model__name">{name(id)}</span>
            <span class="meta">{rowState(id)}</span>
          </div>
          <div
            class="bar"
            class:is-current={id === current}
            role="progressbar"
            aria-label="{name(id)} progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent(id)}
          >
            <b style:width="{percent(id)}%"></b>
          </div>
        </li>
      {/each}
    </ol>
    <p class="hint">One model at a time on the graphics card. Judging opens when the last one finishes.</p>
  </section>
{:else}
  <section class="choose" aria-label="Models to test">
    <span class="bc-label">Translators</span>
    <ul class="models">
      {#each models as m (m.id)}
        {@const w = where(m)}
        <li class="model">
          <label class="pick">
            <input
              type="checkbox"
              checked={chosen[m.id] ?? true}
              onchange={(e) => (chosen[m.id] = e.currentTarget.checked)}
            />
            <span class="model__name">{m.name}</span>
          </label>
          <span class="bc-status" data-state={w.state}>{w.text}</span>
        </li>
      {/each}
    </ul>
    <div class="go">
      <button class="bc-btn bc-btn--primary" type="button" disabled={selected.length === 0} onclick={() => onrun(selected)}>
        Run test
      </button>
      <p class="hint">30 lines per model, translated one by one. You judge them afterwards without seeing which model wrote what.</p>
    </div>
  </section>

  {#if runs.length > 0}
    <section class="earlier" aria-label="Earlier runs">
      <span class="bc-label">Earlier runs</span>
      <ul class="runs">
        {#each runs as run (run.id)}
          <li class="run">
            <span class="run__when">{created(run.created)}</span>
            <span class="meta">{run.judged} of {run.lines} judged</span>
            <button class="bc-btn bc-btn--ghost" type="button" onclick={() => onopen(run)}>
              {run.judged < run.lines ? 'Continue judging' : 'See results'}
            </button>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
{/if}

<style>
  .panel, .choose, .earlier { display: flex; flex-direction: column; gap: var(--space-4); }
  .earlier { margin-top: var(--space-12); }
  .row { display: flex; justify-content: space-between; align-items: baseline; gap: var(--space-4); }
  .meta { font-size: 13px; color: var(--ink-muted); }
  .hint { margin: 0; font-size: 13px; color: var(--ink-faint); max-width: 60ch; }

  .models, .runs { list-style: none; margin: 0; padding: 0; border-bottom: 1px solid var(--line); }
  .model { display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-4) 0; border-top: 1px solid var(--line); }
  .choose .model { flex-direction: row; flex-wrap: wrap; justify-content: space-between; align-items: center; }
  .model__name { font-family: var(--font-display); font-weight: 500; font-size: 26px; line-height: 1.05; }

  .pick { display: inline-flex; align-items: center; gap: var(--space-3); cursor: pointer; }
  .pick input { width: 18px; height: 18px; margin: 0; accent-color: var(--lapis); cursor: pointer; }
  .pick input:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; }

  .bar { height: 4px; background: var(--night-300); border-radius: var(--radius-full); overflow: hidden; }
  .bar b { display: block; height: 100%; background: var(--lapis); transition: width var(--dur-hover) var(--ease-out); }
  .bar.is-current b { background: var(--gold); }

  .go { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-4) var(--space-6); padding-top: var(--space-4); }
  .go .bc-btn { min-width: 160px; }
  .bc-btn:disabled { opacity: 0.5; cursor: default; pointer-events: none; }

  .run { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: var(--space-6); padding: var(--space-2) 0; border-top: 1px solid var(--line); }
  .run__when { font-size: 15px; }
</style>
