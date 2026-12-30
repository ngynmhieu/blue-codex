<script lang="ts" module>
  import { crest, withoutGold } from '$lib/shared/dither';

  /** A game without a cover shows the crest; one module-level value, so it is not redrawn. */
  const quietCrest = withoutGold(crest);
</script>

<script lang="ts">
  /**
   * One game in the row under the page's picture: its cover, small and without gold, as
   * a button that chooses it. The chosen one is fully bright, with a gold line under it.
   */
  import { DitherCanvas, lightMapScene } from '$lib/shared/dither';
  import type { GameSummary } from '../api';
  import { useCover } from './cover.svelte';

  let { game, chosen, small, onchoose }: {
    game: GameSummary;
    chosen: boolean;
    /** For a small window. */
    small: boolean;
    onchoose: (id: string) => void;
  } = $props();

  const cover = useCover(
    () => game.id,
    () => game.cover,
  );
  // Not `cover.scene`, which has the cover's gold: gold belongs to Open and the line.
  const scene = $derived(cover.map ? lightMapScene(cover.map.bytes, 0) : quietCrest);
</script>

<button type="button" class="mini" class:small aria-label={game.title} aria-pressed={chosen} onclick={() => onchoose(game.id)}>
  <span class="art"><DitherCanvas {scene} cellPx={2} fit="cover" ground="night" /></span>
</button>

<style>
  .mini {
    position: relative;
    flex: none;
    width: 120px;
    height: 160px;
    padding: 0;
    border: 0;
    background: none;
    cursor: var(--pointer-hand, pointer);
    opacity: 0.75;
    transition: opacity var(--dur-hover) var(--ease-out), transform var(--dur-hover) var(--ease-out);
  }
  .mini.small { width: 60px; height: 80px; }
  .mini:hover { opacity: 1; transform: translateY(-6px); }
  .mini:focus-visible { outline: 2px solid var(--gold); outline-offset: 4px; }
  .mini[aria-pressed='true'] { opacity: 1; }
  .mini[aria-pressed='true']::after { content: ''; position: absolute; left: 0; right: 0; bottom: -12px; height: 3px; background: var(--gold); }
  .art { position: absolute; inset: 0; overflow: hidden; }
  @media (prefers-reduced-motion: reduce) {
    .mini { transition: none; }
  }
</style>
