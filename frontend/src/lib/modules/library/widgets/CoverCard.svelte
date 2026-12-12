<script lang="ts" module>
  import { crest, withoutGold } from '$lib/shared/dither';

  /**
   * The default cover of a game without its own: the crest with no gold, so the hero
   * book stays the Library's one gold thing. One module-level value, so its identity
   * is stable for the {#key} below.
   */
  const quietCrest = withoutGold(crest);
</script>

<script lang="ts">
  import { DitherCanvas, type Scene } from '$lib/shared/dither';
  import type { GameSummary } from '../api';
  import { useCover } from './cover.svelte';

  /** `scene` is drawn until (or unless) the game's own cover loads. */
  let { game, scene = quietCrest }: { game: GameSummary; scene?: Scene } = $props();

  const cover = useCover(
    () => game.id,
    () => game.cover,
    () => scene,
  );

  const n = (v: number, one: string, many: string) => `${v.toLocaleString('en')} ${v === 1 ? one : many}`;
  const noBrief = $derived(!game.error && game.characters + game.terms + game.scenes === 0);
</script>

<a class="card" href="/games/{game.id}">
  <div class="cover">
    {#key cover.scene}
      <DitherCanvas scene={cover.scene} cellPx={cover.cellPx} ground="night" lantern={cover.own} label="" />
    {/key}
  </div>
  <div class="body">
    {#if game.error}
      <span class="status warn">Cannot read</span>
    {:else if noBrief}
      <span class="status">No Brief yet</span>
    {:else}
      <span class="status"><span class="glyph" aria-hidden="true">◆</span> Brief ready</span>
    {/if}
    <h2 class="title">{game.title}</h2>
    <div class="meter" role="progressbar" aria-label="Translation progress: not started" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
      <span class="fill"></span>
    </div>
    {#if game.error}
      <p class="error">{game.error}</p>
    {:else}
      <p class="counts">{n(game.characters, 'character', 'characters')} · {n(game.terms, 'term', 'terms')} · {n(game.scenes, 'scene', 'scenes')}</p>
    {/if}
  </div>
</a>

<style>
  .card {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    color: inherit;
    text-decoration: none;
    transition: transform var(--dur-reveal) var(--ease-reveal);
  }
  .card:hover,
  .card:focus-visible { transform: translateY(-6px); }
  .card:focus-visible { outline: 2px solid var(--gold); outline-offset: 4px; border-radius: var(--radius-sm); }
  .cover { position: relative; aspect-ratio: 3 / 4; overflow: hidden; border-radius: var(--radius-sm); background: var(--night-100); border: 1px solid var(--line); }
  .body { display: flex; flex-direction: column; gap: var(--space-2); }
  .status { font-family: var(--font-ui); font-stretch: 75%; font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-muted); }
  .glyph { color: var(--lapis); }
  .status.warn { color: var(--warn); }
  .title { margin: 0; font-family: var(--font-display); font-weight: 500; font-size: 24px; line-height: 1.1; }
  .meter { height: 3px; background: var(--night-300); border-radius: var(--radius-full); overflow: hidden; }
  .fill { display: block; width: 0%; height: 100%; background: var(--gold); }
  .counts { margin: 0; font-size: 13px; color: var(--ink-faint); }
  .error { margin: 0; font-size: 13px; color: var(--warn); overflow-wrap: anywhere; }
  @media (prefers-reduced-motion: reduce) {
    .card { transition: none; }
  }
</style>
