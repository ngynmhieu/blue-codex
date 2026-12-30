<script lang="ts" module>
  import { crest, withoutGold } from '$lib/shared/dither';
  import { sceneLight } from '../widgets/night';

  /** The picture of a game without a cover: the crest with no gold, worked out once. */
  let crestLight: Float64Array | null = null;
  const crestPicture = () => (crestLight ??= sceneLight(withoutGold(crest)));
</script>

<script lang="ts">
  /**
   * The Library (`/`): one full-window picture. The chosen game's cover, on the right,
   * dissolves into a night sky of stars; on the left stand its title, its counts and Open
   * (OpenButton); the row along the bottom chooses the game (GameRow). The sky is one
   * canvas (widgets/night.ts). The page never scrolls.
   *
   * Everything that lies on the sky and is marked `data-quiet` is measured, so that no
   * star stands behind it. `notice` lies over the sky: the update's comet.
   */
  import { onMount, tick, untrack, type Snippet } from 'svelte';
  import { errorText } from '$lib/shared/api';
  import { DitherCanvas, coverLight, nightStage } from '$lib/shared/dither';
  import { listGames, type GameList } from '../api';
  import { loadGame, saveGame } from '../settings';
  import { splitTitle } from '../title';
  import { useCover } from '../widgets/cover.svelte';
  import GameRow from '../widgets/GameRow.svelte';
  import { makeNight, nightScene, type Box, type Showing } from '../widgets/night';
  import OpenButton from '../widgets/OpenButton.svelte';

  let { notice }: { notice?: Snippet } = $props();

  /** Cells without a star around everything that lies on the sky. */
  const QUIET_CELLS = 9;

  let list = $state.raw<GameList | null>(null);
  let error = $state<string | null>(null);
  /** The id chosen last; the first game shows when there is no such game. */
  let chosen = $state(loadGame());
  const game = $derived(list ? (list.games.find((g) => g.id === chosen) ?? list.games[0] ?? null) : null);
  const title = $derived(splitTitle(game?.title ?? ''));
  const counts = $derived.by(() => {
    if (!game) return '';
    if (game.characters + game.terms + game.scenes === 0) return 'No Brief yet';
    const n = (v: number, one: string, many: string) => `${v.toLocaleString('en')} ${v === 1 ? one : many}`;
    return `${n(game.characters, 'person', 'people')}, ${n(game.terms, 'word', 'words')}`;
  });

  // The picture changes only once the chosen game's cover is there; the title at once.
  const cover = useCover(
    () => game?.id ?? '',
    () => game?.cover ?? null,
  );
  let showing = $state.raw<Showing | null>(null);
  /** What the picture that shows was made from. */
  let from: Uint8Array | 'crest' | null = null;
  $effect(() => {
    if (!game) {
      showing = null;
      from = null;
      return;
    }
    if (cover.pending) return;
    const map = cover.map;
    const source = map?.bytes ?? 'crest';
    if (source === from) return;
    from = source;
    const now = map ? coverLight(map.bytes, map.gold) : crestPicture();
    untrack(() => (showing = { now, before: showing?.now ?? null, since: performance.now() / 1000 }));
  });

  // --- the window ------------------------------------------------------------

  let page: HTMLElement;
  let above: HTMLDivElement;
  let words: HTMLDivElement;
  let row: HTMLDivElement;
  let size = $state.raw({ width: 0, height: 0 });
  let scaling = $state(1);
  /** Where the words stand, once measured. */
  let place = $state.raw<{ left: number; top: number } | null>(null);
  let quiet = $state.raw<Box[]>([]);

  const stage = $derived(nightStage(size.width, size.height, scaling || 1));
  const small = $derived(size.width < 1700 || size.height < 900);
  const night = $derived(makeNight(stage, quiet));
  const scene = $derived(nightScene(night, showing));

  /**
   * The words stand a quarter of the way down the room between 30 % of the height and the
   * row, with the Open link on whole cells, so its dots line up with the sky's.
   */
  function placeWords() {
    const { cell } = stage;
    const at = words.getBoundingClientRect();
    const link = words.querySelector('a');
    const linkTop = link ? link.getBoundingClientRect().top - at.top : 0;
    const top = 0.3 * size.height + 24;
    const room = row.getBoundingClientRect().top - page.getBoundingClientRect().top - top;
    const free = top + Math.max(0, 0.25 * (room - at.height));
    const whole = (v: number) => (cell ? Math.round(v / cell) * cell : v);
    const left = whole(0.065 * size.width);
    const next = { left, top: whole(free + linkTop) - linkTop };
    if (next.left !== place?.left || next.top !== place.top) place = next;
  }

  /** The boxes, in cells, that no star may stand in. */
  function quieten() {
    const { cell } = stage;
    const at = page.getBoundingClientRect();
    const boxes: Box[] = [];
    for (const element of page.querySelectorAll('[data-quiet]')) {
      const b = element.getBoundingClientRect();
      if (!cell || !b.width || !b.height) continue;
      boxes.push({
        x0: Math.floor((b.left - at.left) / cell) - QUIET_CELLS,
        y0: Math.floor((b.top - at.top) / cell) - QUIET_CELLS,
        x1: Math.ceil((b.right - at.left) / cell) + QUIET_CELLS,
        y1: Math.ceil((b.bottom - at.top) / cell) + QUIET_CELLS,
      });
    }
    // A new list would lay the whole night out again.
    if (JSON.stringify(boxes) !== JSON.stringify(quiet)) quiet = boxes;
  }

  let gone = false;
  /** Each step waits for the one before to be on screen: the sizes, the words, the stars. */
  async function measure() {
    if (gone) return;
    const { width, height } = page.getBoundingClientRect();
    if (width !== size.width || height !== size.height) size = { width, height };
    await tick();
    if (gone) return;
    placeWords();
    await tick();
    if (!gone) quieten();
  }

  $effect(() => {
    void [game, error, scaling];
    untrack(() => void measure());
  });

  async function load() {
    try {
      list = await listGames();
      error = null;
      return true;
    } catch (e) {
      error = errorText(e);
      return false;
    }
  }

  function choose(id: string) {
    chosen = id;
    saveGame(id);
  }

  async function added(id: string) {
    saveGame(id);
    // Chosen only once it is in the list, so the page does not jump to the first game.
    if (await load()) chosen = id;
  }

  function onkeydown(e: KeyboardEvent) {
    const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!step || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return;
    if (!list || !game || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    const next = list.games[list.games.indexOf(game) + step];
    if (next) choose(next.id);
  }

  onMount(() => {
    void load();
    const resized = typeof ResizeObserver === 'function' ? new ResizeObserver(() => void measure()) : null;
    for (const element of [page, words, row]) resized?.observe(element);
    // The comet comes and goes, and so does the row's reason, without any of those resizing.
    const changed = typeof MutationObserver === 'function' ? new MutationObserver(() => void measure()) : null;
    changed?.observe(above, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style', 'class'] });
    changed?.observe(row, { childList: true, subtree: true, characterData: true });
    return () => {
      gone = true;
      resized?.disconnect();
      changed?.disconnect();
    };
  });
</script>

<svelte:window bind:devicePixelRatio={scaling} {onkeydown} />

<main class="page" class:small bind:this={page}>
  <div class="sky">
    <DitherCanvas {scene} cellPx={stage.cellPx} fit="cover" ground="night" animated />
  </div>
  <div class="above" bind:this={above}>{@render notice?.()}</div>
  <div class="words" data-quiet bind:this={words} style:left={place && `${place.left}px`} style:top={place && `${place.top}px`}>
    {#if !list}
      {#if error}<p class="line warn" role="alert" title={error}>{error}</p>{/if}
    {:else if !game}
      <h1>No games yet</h1>
    {:else}
      <h1 aria-live="polite" title={title.name}>{title.name}</h1>
      {#if title.rest}<p class="line rest" title={title.rest}>{title.rest}</p>{/if}
      {#if game.error}
        <p class="line counts warn">Cannot read</p>
        <p class="line warn" title={game.error}>{game.error}</p>
      {:else}
        <p class="line counts" title={counts}>{counts}</p>
      {/if}
      <div class="go">
        <OpenButton href="/games/{game.id}" label="Open {game.title}" cell={stage.cell} {small} />
      </div>
    {/if}
  </div>
  <div class="choose" data-quiet bind:this={row}>
    {#if list}
      <GameRow games={list.games} chosen={game?.id ?? null} {small} problem={error} onchoose={choose} onadded={added} />
    {/if}
  </div>
</main>

<style>
  .page { position: relative; height: calc(100vh - var(--titlebar-h)); overflow: hidden; background: var(--night-100); }
  .sky { position: absolute; inset: 0; overflow: hidden; }
  .above { display: contents; }
  /* The words keep the left of the window, from 6.5 % to 42.5 % of its width. */
  .words {
    position: absolute;
    left: 6.5%;
    top: 40%;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    width: fit-content;
    max-width: 36%;
  }
  h1 {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    max-width: 100%;
    overflow: hidden;
    overflow-wrap: anywhere;
    font-size: var(--text-title);
    line-height: 1.1;
  }
  p { margin: 0; }
  .line { max-width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .rest { font-size: var(--text-head); line-height: 1.2; color: var(--ink-muted); }
  .counts { margin-top: var(--space-3); color: var(--ink-muted); }
  .warn { color: var(--warn); }
  .go { margin-top: 28px; }
  .small h1 { font-size: var(--text-head); }
  .small .rest { font-size: var(--text); }
  /* Tight, so two lines of title and a reason still fit at 960 × 600. */
  .small .counts { margin-top: var(--space-2); }
  .small .go { margin-top: var(--space-3); }
  .choose { position: absolute; left: 6.5%; bottom: 40px; }
</style>
