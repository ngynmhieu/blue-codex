<script lang="ts">
  /**
   * The Library (`/`): a full-width opening image (the written codex page) with the
   * title over its sky, then the shelf: one CoverCard per game and the Add a game card.
   * The hero spans the whole content width; its text and the shelf sit in PageShell's
   * column, and the open book spans exactly that column (a zero-height probe in the
   * hero's PageShell measures it), so its page edges line up with the shelf. The book is
   * swapped to the column's width on mount and whenever the art or the column changes
   * size (debounced); once the 700 face has loaded its writing is rasterised for the
   * book's width too, one mask pixel per dither cell (HERO_CELL_PX / devicePixelRatio
   * CSS px), and again when the display scaling changes.
   */
  import { onMount, type Snippet } from 'svelte';
  import { errorText } from '$lib/shared/api';
  import { DitherCanvas, NO_TEXT, PAGE_LINES, codexPage, rasterizePageText } from '$lib/shared/dither';
  import PageShell from '$lib/shared/ui/PageShell.svelte';
  import { listGames, type GameList } from '../api';
  import CoverCard from '../widgets/CoverCard.svelte';
  import AddGameCard from '../widgets/AddGameCard.svelte';

  /**
   * `notice` stands right under the opening image, and may reach up over it. Without
   * `goldLine` the book's gold line is written in ink, for when the notice is the gold thing.
   */
  let { notice, goldLine = true }: { notice?: Snippet; goldLine?: boolean } = $props();

  const RESIZE_DEBOUNCE_MS = 200;
  /** The hero canvas's dither cell, in device pixels. */
  const HERO_CELL_PX = 2;

  let list = $state<GameList | null>(null);
  let error = $state<string | null>(null);
  /** Until the column is measured the book spans the whole hero. */
  let heroScene = $state(codexPage(NO_TEXT, 0.5));
  let art: HTMLDivElement;
  /** A zero-height block in the hero's PageShell: its box is the content column. */
  let column: HTMLDivElement;
  /** Draws the book again if anything it depends on has changed. Set once mounted. */
  let rebuild = () => {};

  $effect(() => {
    void goldLine;
    rebuild();
  });

  async function load() {
    try {
      list = await listGames();
      error = null;
    } catch (e) {
      error = errorText(e);
    }
  }

  onMount(() => {
    load();

    let fontsReady = false;
    /** The art's box and the column's width, in CSS px, and the device pixel ratio. */
    let size = { width: 0, height: 0, column: 0, dpr: 1 };
    /** What the current scene was built for ('' = nothing yet). */
    let builtFor = '';
    let timer: ReturnType<typeof setTimeout> | undefined;
    let gone = false;

    const measure = () => {
      const a = art.getBoundingClientRect();
      size = {
        width: Math.round(a.width),
        height: Math.round(a.height),
        column: Math.round(column.getBoundingClientRect().width),
        dpr: window.devicePixelRatio || 1,
      };
    };

    rebuild = () => {
      const { width, height, column: book, dpr } = size;
      if (gone || width <= 0 || height <= 0 || book <= 0) return;
      const key = `${fontsReady ? 'text' : 'none'} ${width}x${height} ${book} @${dpr} ${goldLine}`;
      if (key === builtFor) return;
      builtFor = key;
      // The book's half-width in canvas widths; PageShell is centred, and so is the book.
      const half = book / (2 * width);
      // One mask pixel per dither cell, so each stroke lands on the cells that show it.
      const cell = HERO_CELL_PX / dpr;
      const lines = goldLine ? PAGE_LINES : PAGE_LINES.map((l) => ({ ...l, gold: false }));
      const text = fontsReady ? rasterizePageText(lines, { width: book, height }, cell) : NO_TEXT;
      heroScene = codexPage(text, half);
    };

    measure();
    rebuild();

    // A change of display scaling (Windows scaling, or another monitor) changes the
    // cell size even when the CSS box stays the same. The query matches only the
    // current ratio, so it fires once and is set up again for the new one.
    let resolution: MediaQueryList | null = null;
    const watchResolution = () => {
      resolution?.removeEventListener?.('change', onResolution);
      resolution =
        typeof matchMedia === 'function' ? matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`) : null;
      resolution?.addEventListener?.('change', onResolution);
    };
    function onResolution() {
      if (gone) return;
      watchResolution();
      measure();
      rebuild();
    }
    watchResolution();

    // The text argument matters: the 700 face is split into latin and vietnamese
    // files, and only the ones whose unicode-range covers the text are loaded.
    const sample = PAGE_LINES.map((l) => l.text).join(' ');
    document.fonts?.load('700 28px "Cormorant Garamond"', sample).then(
      () => {
        fontsReady = true;
        rebuild();
      },
      () => {},
    );

    const observer =
      typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => {
            clearTimeout(timer);
            timer = setTimeout(() => {
              if (gone) return;
              measure();
              rebuild();
            }, RESIZE_DEBOUNCE_MS);
          })
        : null;
    // The column stops growing at PageShell's max width while the art keeps growing.
    observer?.observe(art);
    observer?.observe(column);

    return () => {
      gone = true;
      observer?.disconnect();
      resolution?.removeEventListener?.('change', onResolution);
      clearTimeout(timer);
    };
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
    <div class="art" bind:this={art}>
      <DitherCanvas scene={heroScene} cellPx={HERO_CELL_PX} ground="night" lantern animated />
    </div>
    <div class="text">
      <PageShell>
        <div class="column" bind:this={column}></div>
        <div class="intro">
          <span class="bc-label">Your library</span>
          <h1>The codex that knows the story</h1>
          {#if summary}<p class="muted">{summary}</p>{/if}
        </div>
      </PageShell>
    </div>
  </section>

  {@render notice?.()}

  <PageShell>
    <!-- A failed first load has no shelf to keep; a failed reload keeps the shelf. -->
    {#if error}
      <p class="error" role="alert">{error}</p>
    {/if}
    {#if list}
      <section class="shelf">
        {#each list.games as game (game.id)}
          <CoverCard {game} />
        {/each}
        <AddGameCard onadded={load} />
      </section>
    {/if}
  </PageShell>
</main>

<style>
  .hero { position: relative; height: 440px; background: var(--night-100); }
  .art { position: absolute; inset: 0; overflow: hidden; background: var(--night-100); }
  /* The text lies over the sky; it lets the pointer through to the art's Lantern. */
  .text { position: absolute; inset: 0; pointer-events: none; }
  .intro { display: flex; flex-direction: column; gap: var(--space-3); padding-top: 62px; }
  h1 { font-size: var(--text-title); line-height: 1; }
  .muted { margin: 0; color: var(--ink-muted); }
  .shelf { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: var(--space-8); padding: var(--space-8) 0; align-items: start; }
  .error { margin: var(--space-8) 0 0; color: var(--warn); }
</style>
