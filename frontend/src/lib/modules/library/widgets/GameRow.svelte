<script lang="ts">
  /**
   * The row under the Library's picture: a small cover for every game, which chooses the
   * game the page shows, and **+**, which opens the folder picker and imports the chosen
   * folder (`onadded` gets the new game's id). Many covers scroll sideways, by the mouse
   * wheel too; the **+** always shows. One line under the row says why a game was refused,
   * or `problem`, whichever is newer.
   */
  import { errorText } from '$lib/shared/api';
  import { work } from '$lib/shared/work.svelte';
  import { importGame, pickGameFolder, type GameSummary } from '../api';
  import SmallCover from './SmallCover.svelte';

  let { games, chosen, small, problem, onchoose, onadded }: {
    games: GameSummary[];
    chosen: string | null;
    /** For a small window. */
    small: boolean;
    /** Why the page could not load the list again, or null. */
    problem: string | null;
    onchoose: (id: string) => void;
    onadded: (id: string) => void;
  } = $props();

  /** Pixels per line when the wheel reports lines (`deltaMode === 1`). */
  const LINE_PX = 40;

  let busy = $state(false);
  let refusal = $state<string | null>(null);
  /** True when `problem` came after the refusal. */
  let problemIsNewer = $state(false);
  const reason = $derived(problem && (problemIsNewer || !refusal) ? problem : refusal);
  let box = $state<HTMLDivElement>();

  $effect(() => {
    if (problem) problemIsNewer = true;
  });

  // The chosen game may have been added, or reached with the arrow keys, out of sight.
  $effect(() => {
    void chosen;
    void small;
    void games;
    const cover = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    // The arrow keys choose from a focused cover too: the focus goes along.
    if (cover && box?.contains(document.activeElement)) cover.focus({ preventScroll: true });
    cover?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  });

  async function add() {
    if (busy) return;
    busy = true;
    work.running++;
    try {
      const path = await pickGameFolder();
      if (path === null) return;
      const id = await importGame(path);
      refusal = null;
      onadded(id);
    } catch (e) {
      refusal = errorText(e);
      problemIsNewer = false;
    } finally {
      busy = false;
      work.running--;
    }
  }

  /** Turns the wheel's up and down into left and right. The page itself never scrolls. */
  function sideways(node: HTMLElement) {
    const onWheel = (e: WheelEvent) => {
      // Zooming and a touchpad's own sideways swipe stay the browser's.
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      // The app's eased wheel, further out, must not see it.
      e.stopPropagation();
      node.scrollLeft += e.deltaMode === 1 ? e.deltaY * LINE_PX : e.deltaMode === 2 ? e.deltaY * node.clientWidth : e.deltaY;
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return { destroy: () => node.removeEventListener('wheel', onWheel) };
  }
</script>

<div class="row" class:small>
  {#if games.length}
    <div class="covers" bind:this={box} use:sideways>
      {#each games as game (game.id)}
        <SmallCover {game} {small} {onchoose} chosen={game.id === chosen} />
      {/each}
    </div>
  {/if}
  <button type="button" class="add" aria-label="Add a game" aria-busy={busy} onclick={add}>+</button>
  {#if reason}<p class="reason" data-quiet role="alert" title={reason}>{reason}</p>{/if}
</div>

<style>
  .row { position: relative; display: flex; align-items: flex-end; gap: 22px; }
  .row.small { gap: 12px; }
  /* The padding, taken back by the margin, keeps the lift, the gold line and the focus
     outline inside the box that scrolls, which would cut them. */
  .covers {
    display: flex;
    gap: inherit;
    max-width: 39vw;
    padding: 16px 8px;
    margin: -16px -8px;
    overflow-x: auto;
    scroll-padding-inline: 8px;
    scrollbar-width: none;
  }
  .add {
    flex: none;
    box-sizing: border-box;
    width: 120px;
    height: 160px;
    padding: 0;
    border: 2px dashed var(--lapis);
    background: none;
    color: var(--lapis);
    font-size: var(--text-head);
    cursor: var(--pointer-quill, pointer);
    opacity: 0.75;
    transition: opacity var(--dur-hover) var(--ease-out), transform var(--dur-hover) var(--ease-out);
  }
  .small .add { width: 60px; height: 80px; }
  .add:hover { opacity: 1; transform: translateY(-6px); }
  .add:focus-visible { opacity: 1; outline: 2px solid var(--gold); outline-offset: 4px; }
  .add[aria-busy='true'] { cursor: progress; }
  /* Below the gold line, and out of the flow so the row does not move when it shows. */
  .reason {
    position: absolute;
    left: 0;
    top: calc(100% + 15px);
    width: max-content;
    max-width: 39vw;
    height: 24px;
    margin: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    line-height: 1.1;
    color: var(--warn);
  }
  @media (prefers-reduced-motion: reduce) {
    .add { transition: none; }
  }
</style>
