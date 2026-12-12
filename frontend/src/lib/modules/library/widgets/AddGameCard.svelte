<script lang="ts">
  /**
   * The last tile on the shelf: one dithered blank page with a folded corner and a
   * bold +, titled "Add a game". A click opens the folder picker and imports the
   * chosen folder; `onadded` gets the new game's id. A refusal shows under the card.
   */
  import { errorText } from '$lib/shared/api';
  import { DitherCanvas, pageCard } from '$lib/shared/dither';
  import { importGame, pickGameFolder } from '../api';

  let { onadded }: { onadded: (id: string) => void } = $props();

  let busy = $state(false);
  let error = $state<string | null>(null);

  async function add() {
    if (busy) return;
    busy = true;
    try {
      const path = await pickGameFolder();
      if (path === null) return;
      const id = await importGame(path);
      error = null;
      onadded(id);
    } catch (e) {
      error = errorText(e);
    } finally {
      busy = false;
    }
  }
</script>

<div class="add">
  <button type="button" class="card" aria-busy={busy} onclick={add}>
    <span class="page"><DitherCanvas scene={pageCard} cellPx={2} ground="night" lantern /></span>
    <span class="title">Add a game</span>
  </button>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</div>

<style>
  .add { display: flex; flex-direction: column; gap: var(--space-3); }
  .card {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: 0;
    border: 0;
    background: none;
    color: var(--ink-muted);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: transform var(--dur-reveal) var(--ease-reveal), color var(--dur-hover) var(--ease-out);
  }
  .card:hover,
  .card:focus-visible { transform: translateY(-6px); color: var(--ink); }
  .card:focus-visible { outline: 2px solid var(--gold); outline-offset: 4px; border-radius: var(--radius-sm); }
  .card[aria-busy='true'] { cursor: progress; }
  .page { position: relative; display: block; width: 100%; aspect-ratio: 3 / 4; overflow: hidden; border-radius: var(--radius-sm); background: var(--night-100); }
  .title { font-family: var(--font-display); font-weight: 500; font-size: 24px; line-height: 1.1; }
  .error { margin: 0; font-size: 13px; color: var(--warn); overflow-wrap: anywhere; }
  @media (prefers-reduced-motion: reduce) {
    .card { transition: none; }
  }
</style>
