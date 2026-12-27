<script lang="ts">
  /** The update's part of the Library: a new version, what it brings, and Update or Later. */
  import { onMount } from 'svelte';
  import { errorText } from '$lib/shared/api';
  import PageShell from '$lib/shared/ui/PageShell.svelte';
  import { installUpdate, type NewVersion } from '../api';
  import { postpone, versionToOffer } from '../offer';

  let found = $state.raw<NewVersion | null>(null);
  let percent = $state<number | null>(null);
  let working = $state(false);
  let problem = $state<string | null>(null);

  const news = $derived((found?.notes ?? '').split('\n').map((row) => row.replace(/^- /, '').trim()).filter(Boolean));
  const doing = $derived(
    percent === 100 ? 'Installing. Blue Codex closes and opens again.' : percent === null ? 'Downloading…' : `Downloading, ${percent}%`,
  );

  onMount(() => {
    let gone = false;
    void versionToOffer().then((version) => {
      if (!gone) found = version;
    });
    return () => (gone = true);
  });

  async function update() {
    working = true;
    problem = percent = null;
    try {
      await installUpdate((p) => (percent = p));
    } catch (e) {
      problem = errorText(e);
      working = false;
    }
  }
  function later() {
    postpone(found!.version);
    found = null;
  }
</script>

{#if found}
  <PageShell>
    <section aria-label="New version">
      <div>
        <h2>Version {found.version} is ready</h2>
        {#if news.length}<ul>{#each news as row (row)}<li>{row}</li>{/each}</ul>{/if}
        {#if problem}<p class="problem" role="alert">The update did not work: {problem}</p>{/if}
      </div>
      {#if working}
        <p class="doing" role="status">{doing}</p>
      {:else}
        <div class="choice">
          <button type="button" class="bc-link update" onclick={update}>{problem ? 'Try again' : 'Update'}</button>
          <button type="button" class="bc-link" onclick={later}>Later</button>
        </div>
      {/if}
    </section>
  </PageShell>
{/if}

<style>
  section { display: flex; justify-content: space-between; align-items: baseline; gap: var(--space-8); margin-top: var(--space-8); font-family: var(--font-display); font-size: 22px; font-weight: 500; line-height: 1.36; animation: appear 700ms var(--ease-out); }
  h2 { margin: 0; font: inherit; color: var(--ink); }
  ul { margin: 0; padding: 0; list-style: none; color: var(--ink-muted); }
  p { margin: 0; }
  .problem { color: var(--warn); overflow-wrap: anywhere; }
  .choice { flex: none; display: flex; gap: 28px; }
  .choice button { font: inherit; }
  .update { color: var(--gold); }
  .doing { flex: none; color: var(--ink-muted); }
  @keyframes appear { from { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { section { animation: none; } }
</style>
