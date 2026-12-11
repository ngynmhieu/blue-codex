<script lang="ts">
  /**
   * The selected star's details beside the Cast sky: name with the gold Gloss under it,
   * aliases, description, what the story reveals (arc notes, "From <scene>") and the
   * forms of address (to whom, "I", "you", from which scene). A polite live region, so
   * a screen reader hears each new selection.
   */
  import Gloss from '$lib/shared/ui/Gloss.svelte';
  import type { Character } from '../api';

  let { character, sceneTitle }: { character: Character; sceneTitle: (id: string) => string } = $props();
</script>

<aside class="panel" aria-live="polite" aria-label="Selected character">
  <header>
    <span class="bc-label">Character</span>
    <h2>{character.name}</h2>
    {#key character.name}<Gloss active width="160px" />{/key}
    {#if character.aliases.length}<p class="aliases">Also {character.aliases.join(' · ')}</p>{/if}
  </header>
  <p class="desc">{character.description}</p>

  {#if character.arc.length}
    <ul class="arc" aria-label="As the story goes on">
      {#each character.arc as a, j (j)}
        <li><span class="from">From {sceneTitle(a.since)}</span>{a.note}</li>
      {/each}
    </ul>
  {/if}

  {#if character.addresses.length}
    <table class="addr">
      <caption class="bc-label">Forms of address</caption>
      <thead>
        <tr><th scope="col">To</th><th scope="col">Says “I”</th><th scope="col">Says “you”</th><th scope="col">From</th></tr>
      </thead>
      <tbody>
        {#each character.addresses as a, j (j)}
          <tr>
            <th scope="row">{a.to}</th>
            <td class="vi">{a.vi_self}</td>
            <td class="vi">{a.vi_other}</td>
            <td class="when">{a.since ? sceneTitle(a.since) : 'the start'}</td>
          </tr>
          {#if a.note}
            <tr class="note"><td colspan="4">{a.note}</td></tr>
          {/if}
        {/each}
      </tbody>
    </table>
  {/if}
</aside>

<style>
  .panel { display: flex; flex-direction: column; gap: var(--space-4); padding: var(--space-6); background: var(--night-200); border: 1px solid var(--line); border-radius: var(--radius-sm); }
  header { display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-2); }
  h2 { margin: 0; font-family: var(--font-display); font-weight: 500; font-size: 38px; line-height: 1; }
  .aliases { margin: 0; font-size: 13px; color: var(--ink-faint); }
  .desc { margin: 0; color: var(--ink-muted); }
  .arc { margin: 0; padding: 0 0 0 var(--space-3); list-style: none; display: flex; flex-direction: column; gap: var(--space-2); border-left: 2px solid var(--line-strong); font-size: 14px; color: var(--ink-muted); }
  .from { display: block; font-stretch: 75%; font-weight: 500; font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--lapis); }
  .addr { width: 100%; border-collapse: collapse; font-size: 14px; }
  caption { text-align: left; padding-bottom: var(--space-2); }
  th, td { text-align: left; padding: 6px var(--space-2) 6px 0; border-top: 1px solid var(--line); vertical-align: baseline; }
  thead th { border-top: 0; font-stretch: 75%; font-weight: 500; font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-faint); }
  tbody th { font-weight: 500; color: var(--ink-muted); }
  .vi { font-family: var(--font-read); font-size: 16px; color: var(--ink); }
  .when { font-size: 13px; color: var(--ink-faint); }
  .note td { border-top: 0; padding-top: 0; font-size: 13px; color: var(--ink-faint); font-style: italic; }
</style>
