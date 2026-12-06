<script lang="ts">
  import { onMount } from 'svelte';
  import { errorText } from '$lib/shared/api';
  import { evalRunning } from '$lib/modules/eval';
  import { listModels, onDownloadProgress, type DownloadProgress, type ModelStatus } from '../api';
  import ModelRow from '../widgets/ModelRow.svelte';

  let models = $state<ModelStatus[]>([]);
  let progress = $state<Record<string, DownloadProgress>>({});
  let listError = $state<string | null>(null);
  let testRunning = $state(false);

  async function refresh() {
    try {
      [models, testRunning] = await Promise.all([listModels(), evalRunning()]);
      listError = null;
    } catch (e) {
      listError = errorText(e);
    }
  }

  onMount(() => {
    let unlisten: (() => void) | undefined;
    let gone = false;
    onDownloadProgress((p) => {
      // The final event can land after the row has finished; never keep a full bar.
      if (p.total !== null && p.done >= p.total) delete progress[p.id];
      else progress[p.id] = p;
    }).then((u) => (gone ? u() : (unlisten = u)));
    refresh();
    return () => {
      gone = true;
      unlisten?.();
    };
  });

  const loaded = $derived(models.find((m) => m.loaded));
</script>

<main class="page">
  <header class="head">
    <span class="bc-label">Settings / Models</span>
    <h1>Models</h1>
    <p class="lede">
      Blue Codex runs one model at a time on your graphics card.
      {#if loaded}<span class="now">{loaded.name} is loaded.</span>{/if}
    </p>
  </header>

  {#if listError}<p class="error" role="alert">{listError}</p>{/if}

  <section class="list" aria-label="Models">
    {#each models as model (model.id)}
      <ModelRow
        {model}
        progress={progress[model.id] ?? null}
        onchange={refresh}
        ondownloadend={() => delete progress[model.id]}
        {testRunning}
      />
    {/each}
  </section>
</main>

<style>
  .page { max-width: 960px; margin: 0 auto; padding: var(--space-12) var(--space-6) var(--space-24); }
  .head { display: flex; flex-direction: column; gap: var(--space-3); margin-bottom: var(--space-8); }
  h1 { margin: 0; font-family: var(--font-display); font-weight: 400; font-size: 56px; line-height: 1; letter-spacing: -0.015em; }
  .lede { margin: 0; color: var(--ink-muted); max-width: 60ch; }
  .now { color: var(--ink); }
  .list { border-bottom: 1px solid var(--line); }
  .error { margin: 0 0 var(--space-6); font-size: 13px; color: var(--warn); }
</style>
