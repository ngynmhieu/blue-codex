<script lang="ts">
  /**
   * Development only (`npm run book`): the drawn book by itself, with invented games
   * or the ones of this computer. The slider turns a page by hand, "Measure" turns twenty and says how smooth that was.
   */
  import { onMount } from 'svelte';
  import { errorText } from '$lib/shared/api';
  import { getCover, listGames, type GameList } from '../api';
  import { createAdding } from '../book/adding.svelte';
  import { createCovers } from '../book/covers.svelte';
  import { INVENTED_LINE, inventedCover, inventedGames } from '../book/invented';
  import { album, bookShape, firstOn, gridFor, spreadOf, spreadsFor, type Area } from '../book/layout';
  import { shortNames } from '../book/names';
  import Book from '../widgets/Book.svelte';
  import OpeningPage from '../widgets/OpeningPage.svelte';
  import StampPage, { type Shelf } from '../widgets/StampPage.svelte';

  const HOW_MANY = [0, 1, 3, 11, 23, 24, 25, 300];
  /** How long the stamp of a new game stays lifted. */
  const SHOWN_MS = 1600;

  let at = $state(0);
  let area = $state.raw<Area>({ width: 0, height: 0, cell: 1 });
  let book: Book;
  let result = $state('');
  let busy = $state(false);

  /** A number of invented games, or the games of this computer. */
  let choice = $state('25');
  let own = $state.raw<GameList | null>(null);
  const games = $derived(choice === 'own' ? (own?.games ?? []) : inventedGames(Number(choice)));

  const covers = createCovers((id) => (id.startsWith('invented-') ? inventedCover(id) : getCover(id)));
  let shown = $state<string | null>(null);
  const adding = createAdding(async (id) => {
    await loadOwn();
    const n = games.findIndex((g) => g.id === id);
    if (n < 0) return;
    at = spreadOf(n, grid);
    shown = id;
    setTimeout(() => (shown = null), SHOWN_MS);
  });

  async function loadOwn() {
    try {
      own = await listGames();
      choice = 'own';
    } catch (e) {
      result = errorText(e);
    }
  }
  function choose() {
    result = '';
    if (choice === 'own') void loadOwn();
    at = Math.min(at, 1);
  }

  const shape = $derived(bookShape(area, 1));
  const things = $derived(games.length + 1);
  const grid = $derived(gridFor(things, shape));
  const spreads = $derived(spreadsFor(things, grid));
  /** The app's text size and its heading size. */
  let sizes = $state.raw<[number, number]>([22, 40]);
  const page = $derived(album(shape, grid, area.cell, sizes));
  let ruler = $state.raw<((text: string) => number) | null>(null);
  const names = $derived(shortNames(games.map((g) => g.title), page.name, ruler ?? (() => 0)));
  const shelf = $derived<Shelf>({ games, names, grid, album: page, cell: area.cell, covers, adding, shown });

  // The open spread first, then its neighbours.
  const here = $derived(Math.round(at));
  $effect(() => {
    if (!area.width) return;
    const on = (n: number) => (n < 1 ? [] : games.slice(firstOn(n, 'L', grid), firstOn(n + 1, 'L', grid)));
    covers.want([here, here + 1, here - 1].flatMap(on));
  });

  onMount(() => {
    const style = getComputedStyle(document.documentElement);
    const px = (token: string) => parseFloat(style.getPropertyValue(token)) || 22;
    sizes = [px('--text'), px('--text-head')];
    const font = `700 ${sizes[0]}px ${style.getPropertyValue('--font')}`;
    const g = document.createElement('canvas').getContext('2d');
    void document.fonts?.load(font, 'aế').finally(() => {
      if (!g) return;
      g.font = font;
      ruler = (text) => g.measureText(text).width;
    });
    return covers.stop;
  });

  // An invented game has no page to go to.
  function stay(e: MouseEvent) {
    if (choice !== 'own' && (e.target as Element).closest('a')) e.preventDefault();
  }

  const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
  /** Goes to `to` in `ms`, and returns the time between each two frames. */
  function turn(to: number, ms: number): Promise<number[]> {
    const from = at;
    const began = performance.now();
    const gaps: number[] = [];
    let before = 0;
    return new Promise((done) => {
      const step = (now: number) => {
        if (before) gaps.push(now - before);
        before = now;
        const k = Math.min(1, Math.max(0, (now - began) / ms));
        at = from + (to - from) * (k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2);
        if (k < 1) requestAnimationFrame(step);
        else done(gaps);
      };
      requestAnimationFrame(step);
    });
  }

  async function measure() {
    busy = true;
    result = 'Turning 20 pages…';
    const long: number[] = [];
    const watch = new PerformanceObserver((list) => long.push(...list.getEntries().map((e) => e.duration)));
    watch.observe({ type: 'longtask' });
    // To and fro between the first spreads of stamps.
    const last = Math.min(5, spreads - 1) - 1;
    const stop = (n: number) => 1 + last - Math.abs((n % (2 * last)) - last);
    at = 1;
    await wait(1500);
    long.length = 0;
    const gaps: number[] = [];
    let first = 0;
    for (let n = 0; n < 20; n++) {
      gaps.push(...(await turn(stop(n + 1), 900)));
      await wait(250);
      if (n === 9) first = book.numbers().bytes;
    }
    const rest = book.numbers().draws;
    await wait(3000);
    const { draws, bytes, still } = book.numbers();
    watch.disconnect();
    gaps.sort((a, b) => a - b);
    const p95 = gaps[Math.floor(gaps.length * 0.95)];
    const worst = gaps[gaps.length - 1];
    const mb = (v: number) => (v / 1e6).toFixed(1);
    const good = !still && p95 <= 17.5 && worst <= 50 && bytes <= 40e6 && draws === rest;
    result = [
      still ? 'The graphics card does not draw here.' : good ? 'Good: all within the limits.' : 'Not within the limits.',
      `95 of 100 frames within ${p95.toFixed(1)} ms (limit 17), the slowest ${worst.toFixed(1)} ms (limit 50).`,
      `Longest stop: ${Math.round(Math.max(0, ...long))} ms (limit 50; 0 means none over 50).`,
      `Pictures: ${mb(first)} MB after 10 pages, ${mb(bytes)} MB after 20 (limit 40).`,
      `At rest: drawn ${draws - rest} times in 3 s (should be 0).`,
      `Window ${innerWidth} × ${innerHeight}, scaling ${Math.round(devicePixelRatio * 100)} %.`,
    ].join('\n');
    busy = false;
  }

  // tools/book/check.mjs works the page through this.
  onMount(() => {
    Object.assign(window, { devBook: { open: (n: number) => (at = n), games: (n: string) => (choice = n), pictures: () => book.numbers().pages } });
  });

  let card: WEBGL_lose_context | null = null;
  function lose() {
    card = document.querySelector('canvas')?.getContext('webgl2')?.getExtension('WEBGL_lose_context') ?? null;
    card?.loseContext();
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="room" onclickcapture={stay}>
  <Book bind:this={book} bind:area {at} {spreads}>
    {#snippet page(n, side)}
      {#if n === 0}<OpeningPage {side} line={choice === 'own' ? (own?.opening ?? null) : games.length ? INVENTED_LINE : null} />{:else}<StampPage {shelf} spread={n} {side} />{/if}
    {/snippet}
  </Book>
</div>
<div class="tools">
  <label>Turn <input type="range" min="0" max={spreads - 1} step="0.001" bind:value={at} /></label>
  <label>
    Games
    <select bind:value={choice} onchange={choose}>
      {#each HOW_MANY as n (n)}<option value={String(n)}>{n}</option>{/each}
      <option value="own">yours</option>
    </select>
  </label>
  <button class="bc-link" onclick={measure} disabled={busy || spreads < 3}>Measure</button>
  <button class="bc-link" onclick={lose}>Lose the graphics card</button>
  <button class="bc-link" onclick={() => card?.restoreContext()}>Give it back</button>
</div>
{#if result}<pre role="status">{result}</pre>{/if}

<style>
  .room { height: calc(100vh - var(--titlebar-h) - 48px); }
  .tools { position: fixed; z-index: 2; left: 0; right: 0; bottom: 0; height: 48px; box-sizing: border-box; display: flex; gap: var(--space-6); padding: var(--space-2) var(--space-6); white-space: nowrap; background: var(--night-100); }
  select { background: var(--night-300); color: var(--ink); border: 1px solid var(--line-strong); font: inherit; }
  input { width: min(240px, 15vw); vertical-align: middle; accent-color: var(--lapis); }
  pre { position: fixed; z-index: 2; right: 0; bottom: 48px; margin: 0; padding: var(--space-4); background: var(--night-100); font: inherit; white-space: pre-line; }
</style>
