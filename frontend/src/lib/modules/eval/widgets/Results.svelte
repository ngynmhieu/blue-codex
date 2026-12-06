<script lang="ts">
  import type { ModelStatus } from '$lib/modules/models';
  import type { ModelSummary } from '../api';

  let {
    rows,
    models,
    busy = false,
    onuse,
  }: {
    /** Best average first. */
    rows: ModelSummary[];
    models: ModelStatus[];
    busy?: boolean;
    onuse: (id: string) => void;
  } = $props();

  const model = (id: string) => models.find((m) => m.id === id);
  const seconds = (ms: number) => (ms === 0 ? '–' : `${(ms / 1000).toFixed(1)} s`);
</script>

<table class="results">
  <thead>
    <tr>
      <th scope="col">Model</th>
      <th scope="col" class="num">Average score</th>
      <th scope="col" class="num">Wins</th>
      <th scope="col" class="num">Failures</th>
      <th scope="col" class="num">Average time</th>
      <th scope="col" class="num">P90 time</th>
      <th scope="col"><span class="sr">Translator</span></th>
    </tr>
  </thead>
  <tbody>
    {#each rows as row, i (row.model_id)}
      {@const m = model(row.model_id)}
      <tr>
        <th scope="row" class="name">{m?.name ?? row.model_id}</th>
        <td class="num"><span class="score">{row.avg_score.toFixed(2)}</span><span class="of">/ 3</span></td>
        <td class="num">{row.wins}</td>
        <td class="num" class:warn={row.failures > 0}>{row.failures}</td>
        <td class="num">{seconds(row.avg_ms)}</td>
        <td class="num">{seconds(row.p90_ms)}</td>
        <td class="act">
          {#if m?.is_translator}
            <span class="bc-status">Translator</span>
          {:else}
            <button
              class="bc-btn {i === 0 ? 'bc-btn--primary' : 'bc-btn--outline'}"
              type="button"
              disabled={busy}
              onclick={() => onuse(row.model_id)}>Use as translator</button
            >
          {/if}
        </td>
      </tr>
    {/each}
  </tbody>
</table>
<p class="note">Score 0 failed, 1 wrong meaning, 2 understandable, 3 natural and right tone. Wins count the lines you starred. Times are per line.</p>

<style>
  .results { width: 100%; border-collapse: collapse; }
  th, td { padding: var(--space-4) var(--space-3); border-bottom: 1px solid var(--line); text-align: left; vertical-align: middle; }
  thead th {
    padding-top: 0;
    font-family: var(--font-ui);
    font-stretch: 75%;
    font-weight: 500;
    font-size: 12px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--ink-muted);
  }
  tbody tr:first-child > * { padding-top: var(--space-6); padding-bottom: var(--space-6); }
  .name { font-family: var(--font-display); font-weight: 500; font-size: 26px; line-height: 1.05; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .score { font-family: var(--font-display); font-size: 32px; line-height: 1; font-variant-numeric: lining-nums tabular-nums; }
  .of { margin-left: var(--space-1); font-size: 13px; color: var(--ink-faint); }
  .warn { color: var(--warn); }
  .act { text-align: right; white-space: nowrap; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .bc-btn:disabled { opacity: 0.5; cursor: default; pointer-events: none; }
  .note { margin: var(--space-4) 0 0; font-size: 13px; color: var(--ink-faint); max-width: 70ch; }
</style>
