<script lang="ts">
  /**
   * The open book in the night, as wide as the window. `page` says what stands on each
   * page; `at` is the place where the book is open (0 the opening, 1 the next spread, 1.5
   * a page half turned). The graphics card draws it (book/stage.ts); if it cannot, the
   * book stands still (book/still.ts) and changes from spread to spread.
   */
  import { onMount, untrack, type Snippet } from 'svelte';
  import { reducedMotion, register, smooth, wake, type Drawable } from '$lib/shared/dither';
  import { Paper, type Box, type PagePicture } from '$lib/shared/paper';
  import { LINES_IN_DOTS_FROM, bookShape, type Area } from '../book/layout';
  import { createStage, pageKey, type Pages, type Side, type Stage } from '../book/stage';
  import { drawStill } from '../book/still';

  let {
    at,
    spreads,
    page,
    area = $bindable({ width: 0, height: 0, cell: 1 }),
  }: {
    at: number;
    spreads: number;
    page: Snippet<[number, Side]>;
    /** Told to the outside: the room that the book has. What stands on a page is worked out from it. */
    area?: Area;
  } = $props();

  /** The pixels of the screen that one dither cell takes. */
  const CELL_PX = 2;
  /** The window must be left alone for so long before the book is drawn in its new size. */
  const RESIZED_MS = 200;
  /** Share of the way that the pointer's light goes on or off in a 60th of a second. */
  const LIGHT_EASE = 0.12;

  let box: HTMLDivElement;
  let moving: HTMLCanvasElement;
  let standing: HTMLCanvasElement;
  /** The graphics card does not draw: the still book shows. */
  let still = $state(false);
  let scaling = $state(1);

  const pages: Pages = new Map();
  let stage: Stage | null = null;
  let draws = 0;

  const here = $derived(Math.round(at));
  const place = $derived(still || reducedMotion() ? here : at);
  /** The open spread and its neighbours: only these are there at all. */
  const near = $derived([here - 1, here, here + 1].filter((n) => n >= 0 && n < spreads));
  const shape = $derived(bookShape(area, 1));
  const opening = $derived(bookShape(area, 0));

  /** Are the words of this spread as large as the dots can show, so that they stay in dots? */
  const inDots = (n: number) => n === 0 && area.width >= LINES_IN_DOTS_FROM;
  const atRest = (n: number) => Math.abs(place - n) < 0.03;

  const light = { x: 0, y: 0, on: 0 };
  let pointed = false;
  let last = 0;
  let drawnAt = -1;
  const drawable: Drawable = {
    visible: true,
    dirty: false,
    get animated() {
      // The stars show on the opening only.
      return !still && (place < 1 || place !== drawnAt || Math.abs(light.on - (pointed ? 1 : 0)) > 0.01);
    },
    get fast() {
      return place !== drawnAt;
    },
    draw(t) {
      draws++;
      drawable.dirty = false;
      light.on += ((pointed ? 1 : 0) - light.on) * (1 - (1 - LIGHT_EASE) ** (Math.min(0.1, t - last) * 60));
      last = t;
      drawnAt = place;
      if (still) drawStill(standing, area, pages, here, !inDots(here));
      else stage?.draw({ at: place, spreads, t: reducedMotion() ? 0 : t, light, sharp: (n) => atRest(n) && !inDots(n) });
    },
  };
  function redraw() {
    drawable.dirty = true;
    wake();
  }

  function painted(key: string, picture: PagePicture, part?: Box) {
    pages.set(key, picture);
    stage?.page(key, picture, part);
    redraw();
  }

  $effect(() => {
    void [place, spreads, still];
    untrack(redraw);
  });
  $effect(() => {
    const kept = new Set(near.flatMap((n) => [pageKey(n, 'L'), pageKey(n, 'R')]));
    for (const key of [...pages.keys()])
      if (!kept.has(key)) {
        pages.delete(key);
        stage?.page(key);
      }
  });
  $effect(() => {
    void scaling;
    untrack(measure);
  });

  function measure() {
    if (!box) return;
    area = { width: box.clientWidth, height: box.clientHeight, cell: CELL_PX / (window.devicePixelRatio || 1) };
    stage?.resize(area);
    redraw();
  }

  /** Starts the graphics card, also after it was lost. */
  function start() {
    try {
      stage = createStage(moving);
    } catch (e) {
      console.error(e);
      stage = null;
    }
    still = !stage;
    stage?.resize(area);
    for (const [key, picture] of pages) stage?.page(key, picture);
    redraw();
  }

  onMount(() => {
    measure();
    start();
    const lost = (e: Event) => {
      e.preventDefault(); // Without this the browser does not give it back.
      stage = null;
      still = true;
    };
    moving.addEventListener('webglcontextlost', lost);
    moving.addEventListener('webglcontextrestored', start);

    let timer: ReturnType<typeof setTimeout>;
    const watch = new ResizeObserver(() => {
      if (box.clientWidth === area.width && box.clientHeight === area.height) return;
      clearTimeout(timer);
      timer = setTimeout(measure, area.width ? RESIZED_MS : 0);
    });
    watch.observe(box);
    const unregister = register(drawable);
    return () => {
      clearTimeout(timer);
      watch.disconnect();
      unregister();
      moving.removeEventListener('webglcontextlost', lost);
      moving.removeEventListener('webglcontextrestored', start);
      stage?.stop();
      stage = null;
    };
  });

  function point(e: PointerEvent) {
    const r = box.getBoundingClientRect();
    light.x = e.clientX - r.left;
    light.y = e.clientY - r.top;
    pointed = true;
    redraw();
  }
  function leave() {
    pointed = false;
    redraw();
  }

  /** For `/dev/book`: how often the book was drawn, the graphics memory of its pictures, and the pictures. */
  export const numbers = () => ({ draws, bytes: stage?.bytes() ?? 0, still, pages });
</script>

<svelte:window bind:devicePixelRatio={scaling} />

<div class="book" bind:this={box} onpointermove={point} onpointerleave={leave} role="presentation">
  <canvas bind:this={moving} class:off={still} aria-hidden="true"></canvas>
  <canvas bind:this={standing} class:off={!still} aria-hidden="true"></canvas>
  {#if area.width}
    {#each near as n (n)}
      <!-- The opening's pages are smaller, but as many cells: they grow when the book opens. -->
      {@const from = n === 0 ? opening : shape}
      <div
        class="spread"
        class:hidden={Math.abs(place - n) >= 0.05}
        style:left="{from.middle - from.half}px"
        style:top="{from.top}px"
        style:opacity={inDots(n) ? 0 : 1 - smooth(0.01, 0.05, Math.abs(place - n))}
      >
        {#each ['L', 'R'] as const as side (side)}
          <Paper width={from.half} height={from.height} cell={area.cell * (from.half / shape.half)} onpaint={(picture, part) => painted(pageKey(n, side), picture, part)}>
            {@render page(n, side)}
          </Paper>
        {/each}
      </div>
    {/each}
  {/if}
</div>

<style>
  .book { position: relative; height: 100%; overflow: hidden; background: var(--night-100); }
  canvas { position: absolute; left: 0; top: 0; image-rendering: pixelated; }
  .off { visibility: hidden; }
  .spread { position: absolute; display: flex; }
  .hidden { visibility: hidden; }
</style>
