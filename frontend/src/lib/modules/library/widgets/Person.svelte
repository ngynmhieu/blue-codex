<script lang="ts">
  /**
   * The selected star's details beside the sky: who they are, and the words they use
   * for "I" and "you" with each person. What the story changes later stays covered
   * until asked for. A polite live region, so a screen reader hears each selection.
   */
  import type { Character } from '../api';

  let { character, sceneTitle }: { character: Character; sceneTitle: (id: string) => string } = $props();

  const now = $derived(character.addresses.filter((a) => !a.since));
  const later = $derived(character.addresses.filter((a) => a.since || a.note));
  const covered = $derived(later.length + character.arc.length > 0);
  /** The character whose later story is uncovered. */
  let shown = $state<Character | null>(null);
</script>

<aside class="person" aria-live="polite" aria-label="Selected person">
  <h2>{character.name}</h2>
  {#if character.aliases.length}<p class="also">{character.aliases.join(', ')}</p>{/if}
  <p class="about">{character.description}</p>

  {#if now.length}
    <table>
      <thead><tr><th scope="col">Speaking to</th><th scope="col">I</th><th scope="col">you</th></tr></thead>
      <tbody>
        {#each now as a, i (i)}
          <tr><th scope="row">{a.to}</th><td lang="vi">{a.vi_self}</td><td lang="vi">{a.vi_other}</td></tr>
        {/each}
      </tbody>
    </table>
  {/if}

  {#if covered}
    {#if shown === character}
      <ul>
        {#each character.arc as a, i (i)}<li><span>{sceneTitle(a.since)}</span>{a.note}</li>{/each}
        {#each later as a, i (i)}
          <li>
            <span>{a.since ? `${sceneTitle(a.since)}, to ${a.to}` : `To ${a.to}`}</span>
            {#if a.since}<b lang="vi">{a.vi_self} → {a.vi_other}</b>{/if}
            {a.note ?? ''}
          </li>
        {/each}
      </ul>
      <button type="button" class="bc-link" onclick={() => (shown = null)}>Cover it again</button>
    {:else}
      <button type="button" class="bc-link" onclick={() => (shown = character)}>Show what the story changes</button>
    {/if}
  {/if}
</aside>

<style>
  p { margin: 0; }
  .also { margin-top: var(--space-1); color: var(--ink-muted); }
  .about { margin: var(--space-4) 0 28px; }
  table { width: 100%; margin-bottom: 28px; border-collapse: collapse; }
  th, td { padding: 5px var(--space-4) 5px 0; text-align: left; font-weight: 500; vertical-align: baseline; }
  td, th:not(:first-child) { min-width: 56px; white-space: nowrap; }
  thead th { color: var(--ink-faint); }
  tbody th { color: var(--ink-muted); }
  ul { margin: 0 0 var(--space-4); padding: 0; list-style: none; }
  li { margin-bottom: var(--space-4); color: var(--ink-muted); }
  li span { display: block; color: var(--lapis); }
  li b { font-weight: 500; color: var(--ink); }
</style>
