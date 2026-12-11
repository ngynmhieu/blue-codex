<script lang="ts">
  import type { GameSummary } from '../api';

  let { game }: { game: GameSummary } = $props();

  const plural = (n: number, one: string, many: string) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
</script>

<article class="card">
  <div class="art"><img src="/art/art-gem.png" alt="" width="200" height="200" /></div>
  <div class="body">
    {#if game.error}
      <span class="bc-status" data-state="warn">Cannot read</span>
    {:else if game.characters + game.terms + game.scenes === 0}
      <span class="bc-status" data-state="off">No Brief yet</span>
    {:else}
      <span class="bc-status">Brief ready</span>
    {/if}
    <h2 class="title">{game.title}</h2>
    {#if game.error}
      <p class="error">{game.error}</p>
    {:else}
      <p class="counts">
        {plural(game.characters, 'character', 'characters')} · {plural(game.terms, 'term', 'terms')}<br />
        {plural(game.scenes, 'scene', 'scenes')} in the story
      </p>
    {/if}
    <div class="actions">
      <a class="bc-btn bc-btn--outline" href="/games/{game.id}">Open Brief</a>
    </div>
  </div>
</article>

<style>
  .card {
    display: grid;
    grid-template-columns: 150px minmax(0, 1fr);
    gap: var(--space-6);
    background: var(--night-200);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    overflow: hidden;
  }
  .art { min-height: 260px; border-right: 1px solid var(--line); background: var(--field-700); }
  .art img { display: block; width: 100%; height: 100%; object-fit: cover; image-rendering: pixelated; }
  .body { display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-6) var(--space-6) var(--space-6) 0; }
  .title { margin: 0; font-family: var(--font-display); font-weight: 500; font-size: 28px; line-height: 1.05; }
  .counts { margin: 0; font-size: 13px; color: var(--ink-faint); }
  .error { margin: 0; font-size: 13px; color: var(--warn); overflow-wrap: anywhere; }
  .actions { display: flex; margin-top: auto; }
  .actions a { flex: 1; text-decoration: none; }
</style>
