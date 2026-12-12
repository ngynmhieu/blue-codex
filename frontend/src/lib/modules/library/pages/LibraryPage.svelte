<script lang="ts">
  /**
   * The Library (`/`): a full-width opening image (the written codex page) with the
   * title over its sky, then the shelf: one CoverCard per game and the Add a game card.
   * The hero spans the whole content width; its text and the shelf sit in PageShell's
   * column. The page's writing is rasterised once the 700 face has loaded and again
   * when the hero's box changes size (debounced), for the book's width (at most
   * BOOK_ASPECT × the height: on a wider window the book keeps its size).
   */
  import { onMount } from 'svelte';
  import { errorText } from '$lib/shared/api';
  import { BOOK_ASPECT, DitherCanvas, NO_TEXT, PAGE_LINES, codexPage, rasterizePageText } from '$lib/shared/dither';
  import PageShell from '$lib/shared/ui/PageShell.svelte';
  import { listGames, type GameList } from '../api';
  import CoverCard from '../widgets/CoverCard.svelte';
  import AddGameCard from '../widgets/AddGameCard.svelte';

  const RESIZE_DEBOUNCE_MS = 200;

  let list = $state<GameList | null>(null);
  let error = $state<string | null>(null);
  let heroScene = $state(codexPage(NO_TEXT));
  let art: HTMLDivElement;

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
    let size = { width: art.clientWidth, height: art.clientHeight };
    /** The box size the current writing was drawn for ('' = none yet). */
    let builtFor = '';
    let timer: ReturnType<typeof setTimeout> | undefined;
    let gone = false;

    const rebuild = () => {
      if (gone || !fontsReady || size.width <= 0 || size.height <= 0) return;
      const key = `${size.width}x${size.height}`;
      if (key === builtFor) return;
      builtFor = key;
      const book = { width: Math.min(size.width, Math.round(BOOK_ASPECT * size.height)), height: size.height };
      heroScene = codexPage(rasterizePageText(PAGE_LINES, book));
    };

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
        ? new ResizeObserver((entries) => {
            const r = entries[0].contentRect;
            size = { width: Math.round(r.width), height: Math.round(r.height) };
            clearTimeout(timer);
            timer = setTimeout(rebuild, RESIZE_DEBOUNCE_MS);
          })
        : null;
    observer?.observe(art);

    return () => {
      gone = true;
      observer?.disconnect();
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
      <DitherCanvas scene={heroScene} cellPx={3} ground="night" lantern animated />
    </div>
    <div class="text">
      <PageShell>
        <div class="intro">
          <span class="bc-label">Your library</span>
          <h1>The codex that knows the story</h1>
          {#if summary}<p class="muted">{summary}</p>{/if}
        </div>
      </PageShell>
    </div>
  </section>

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
  h1 { margin: 0; max-width: 520px; font-family: var(--font-display); font-weight: 500; font-size: 56px; line-height: 1.02; letter-spacing: -0.015em; }
  .muted { margin: 0; color: var(--ink-muted); }
  .shelf { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: var(--space-8); padding: var(--space-8) 0; align-items: start; }
  .error { margin: var(--space-8) 0 0; color: var(--warn); }
</style>
