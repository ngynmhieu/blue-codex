<script lang="ts" module>
  import type { GameSummary } from '../api';
  import type { Adding } from '../book/adding.svelte';
  import type { Covers } from '../book/covers.svelte';
  import type { Album, Grid } from '../book/layout';

  /** What all pages of stamps share. */
  export interface Shelf {
    games: GameSummary[];
    /** The names as they fit under the stamps. */
    names: string[];
    grid: Grid;
    album: Album;
    cell: number;
    covers: Covers;
    adding: Adding;
    /** The id of a game whose stamp is lifted for a moment, so that you see where it went. */
    shown: string | null;
  }
</script>

<script lang="ts">
  /** One page of stamps. After the last game comes "Add a game", then empty places. */
  import { firstOn } from '../book/layout';
  import type { Side } from '../book/stage';
  import Stamp from './Stamp.svelte';

  let { shelf, spread, side }: { shelf: Shelf; spread: number; side: Side } = $props();

  const first = $derived(firstOn(spread, side, shelf.grid));
  const count = $derived(shelf.games.length);
  /** "Add a game" is on this spread, so a refusal is told here. */
  const addsHere = $derived(count < firstOn(spread + 1, 'L', shelf.grid) && count >= firstOn(spread, 'L', shelf.grid));
</script>

{#if side === 'L'}
  <p class="count" style:left="{shelf.album.margin}px" style:top="{shelf.album.head.y}px" style:font-size="{shelf.album.head.size}px">
    {count} {count === 1 ? 'game' : 'games'}
  </p>
{:else if addsHere && shelf.adding.refused}
  <p class="refused" role="alert" style:left="{shelf.album.margin}px" style:right="{shelf.album.margin}px" style:height="{shelf.album.head.y + shelf.album.head.size * 1.1}px">
    <span>{shelf.adding.refused}</span>
  </p>
{/if}
<ul>
  {#each shelf.album.places as place, k (k)}
    {@const n = first + k}
    {@const game = shelf.games[n]}
    <Stamp
      {place}
      {game}
      cell={shelf.cell}
      nameWidth={shelf.album.name}
      name={shelf.names[n]}
      picture={game && !game.error ? shelf.covers.of(game) : null}
      shown={!!game && game.id === shelf.shown}
      adding={n === count ? shelf.adding : undefined}
    />
  {/each}
</ul>

<style>
  p { position: absolute; margin: 0; line-height: 1.1; }
  ul { margin: 0; padding: 0; list-style: none; }
  .refused { top: 0; display: flex; align-items: flex-end; overflow-wrap: anywhere; }
</style>
