<script lang="ts">
  import { onMount } from 'svelte';
  import { errorText } from '$lib/shared/api';
  import { listGames, type GameList } from '../api';
  import GameCard from '../widgets/GameCard.svelte';

  let list = $state<GameList | null>(null);
  let error = $state<string | null>(null);

  onMount(async () => {
    try {
      list = await listGames();
    } catch (e) {
      error = errorText(e);
    }
  });

  const summary = $derived.by(() => {
    if (!list) return '';
    const n = list.games.length;
    if (n === 0) return 'No games yet';
    const ready = list.games.filter((g) => !g.error && g.characters + g.terms + g.scenes > 0).length;
    return `${n} ${n === 1 ? 'game' : 'games'} · ${ready} with a Brief`;
  });
</script>

<main>
  <section class="hero">
    <div class="intro">
      <span class="bc-label">Your library</span>
      <h1>The codex that<br />knows the story</h1>
      {#if summary}<p class="muted">{summary}</p>{/if}
    </div>
    <div class="hero-art"><img src="/art/hero-codex.png" alt="" width="720" height="480" /></div>
  </section>

  {#if error}
    <p class="error" role="alert">{error}</p>
  {:else if list && list.games.length === 0}
    <section class="empty bc-drop">
      <span class="bc-label">Add a game</span>
      <span class="empty-title">Put a game folder here</span>
      <span>Copy a game's folder (its <b>game.json</b> and <b>knowledge/</b>) into</span>
      <code>{list.dir}</code>
    </section>
  {:else if list}
    <section class="games">
      {#each list.games as game (game.id)}
        <GameCard {game} />
      {/each}
    </section>
  {/if}
</main>

<style>
  .hero { display: grid; grid-template-columns: minmax(0, 1fr) 520px; min-height: 280px; border-bottom: 1px solid var(--line); }
  .intro { display: flex; flex-direction: column; justify-content: flex-end; gap: var(--space-3); padding: var(--space-12) 40px; }
  h1 { margin: 0; font-family: var(--font-display); font-weight: 400; font-size: 56px; line-height: 1; letter-spacing: -0.015em; }
  .muted { margin: 0; color: var(--ink-muted); }
  .hero-art { position: relative; overflow: hidden; border-left: 1px solid var(--line); background: var(--field-700); }
  .hero-art img { position: absolute; left: -100px; top: -70px; width: 720px; height: 480px; image-rendering: pixelated; }
  .games { display: grid; grid-template-columns: repeat(auto-fill, minmax(380px, 1fr)); gap: var(--space-8); padding: var(--space-8) 40px; }
  .empty { margin: var(--space-8) 40px; }
  .empty-title { font-family: var(--font-display); font-size: 28px; color: var(--ink); line-height: 1.1; }
  .empty b { color: var(--ink); font-weight: 500; }
  code { font-family: var(--font-code); font-size: 13px; color: var(--ink); overflow-wrap: anywhere; }
  .error { margin: var(--space-8) 40px; color: var(--warn); }
  @media (max-width: 900px) {
    .hero { grid-template-columns: 1fr; }
    .hero-art { display: none; }
  }
</style>
