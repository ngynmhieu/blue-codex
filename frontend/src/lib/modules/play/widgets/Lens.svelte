<script lang="ts">
  /**
   * Translate an area: drag over text in the game and read its Vietnamese there. The
   * picture is held still meanwhile, the area stays bright inside gold dots and the rest
   * goes dark. It listens on the video under it and takes no mouse itself, so a click that
   * does not move keeps its meaning. See frontend/docs/modules/play.md, "Translate an area".
   */
  import { onMount } from 'svelte';
  import { errorText } from '$lib/shared/api';
  import { reducedMotion } from '$lib/shared/dither';
  import { cancelLookup, translateArea, type Answer, type Area } from '../api';
  import { placeTexts, type LensText } from '../lens';
  import { cutOut } from '../picture';
  import { LAYER } from '../place';

  let { game, video, box, open = $bindable(false) }: {
    /** Null for a game without a folder: nothing is kept. */
    game: string | null;
    video: HTMLVideoElement;
    /** Where the picture is, inside the stage. */
    box: { left: number; top: number; width: number; height: number };
    /** The picture is held. */
    open?: boolean;
  } = $props();

  /** A press that moves less, in screen pixels, is a click. */
  const DRAG_PX = 6;
  /** A smaller area, on the layer, is a slip of the hand. */
  const SMALLEST = { width: 30, height: 20 };
  const SAY_WAIT_MS = 2000;
  const DOT = { size: 6, every: 12 };
  const NOTHING = 'Nothing to translate here';
  const WAITING = 'Translating… The first time can take a minute.';

  let held: HTMLCanvasElement;
  let dots: HTMLCanvasElement;
  let probe: HTMLParagraphElement;
  let area = $state.raw<Area | null>(null);
  let waiting = $state(false);
  let texts = $state.raw<LensText[]>([]);
  let fonts = $state(0);

  /** The place and the pointer of a press; `dragging` once it moved. */
  let press: { x: number; y: number; from: { x: number; y: number }; pointer: number } | null = null;
  let dragging = false;
  /** The click of a drag, or of the press that ends this, is not for the video. */
  let swallow = false;
  /** Counts what was asked; the answer to an older one is not shown. */
  let asked = 0;

  /** The layer is as wide as the subtitles', and has the picture's own shape. */
  const layerHeight = $derived(box.width ? (LAYER.width * box.height) / box.width : LAYER.height);
  const placed = $derived.by(() => {
    void fonts;
    return area && texts.length && probe ? placeTexts(texts, area, heightOf, layerHeight) : { texts: [], over: false };
  });

  function heightOf(vi: string, width: number, size: number) {
    Object.assign(probe.style, { width: `${width}px`, fontSize: `${size}px` });
    probe.textContent = vi;
    const height = probe.offsetHeight;
    probe.textContent = '';
    return height;
  }

  /** From the screen to the layer; places beside the picture count as its edge. */
  function onLayer(e: PointerEvent) {
    const picture = video.getBoundingClientRect();
    const scale = LAYER.width / box.width;
    const inside = (v: number, most: number) => Math.min(most, Math.max(0, v * scale));
    return { x: inside(e.clientX - picture.left - box.left, LAYER.width), y: inside(e.clientY - picture.top - box.top, layerHeight) };
  }

  function pressed(e: PointerEvent) {
    swallow = false;
    if (e.button || !video.videoWidth || press) return;
    press = { x: e.clientX, y: e.clientY, from: onLayer(e), pointer: e.pointerId };
    // So that letting go is heard too when that happens beside the picture.
    video.setPointerCapture?.(e.pointerId);
  }

  function moved(e: PointerEvent) {
    if (!press || e.pointerId !== press.pointer) return;
    if (!dragging) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) <= DRAG_PX) return;
      start();
    }
    const [a, b] = [press.from, onLayer(e)];
    area = { left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y) };
  }

  function start() {
    dragging = swallow = true;
    forget();
    if (open) return;
    held.width = video.videoWidth;
    held.height = video.videoHeight;
    held.getContext('2d', { willReadFrequently: true })?.drawImage(video, 0, 0);
    open = true;
    // In full screen a short Esc is then ours, and does not leave full screen.
    if (document.fullscreenElement) void keys()?.lock?.(['Escape']).catch(() => {});
  }

  function lifted(e: PointerEvent) {
    if (!press || e.pointerId !== press.pointer) return;
    const dragged = dragging;
    press = null;
    dragging = false;
    swallow ||= open;
    if (!open) return;
    const big = area && area.right - area.left >= SMALLEST.width && area.bottom - area.top >= SMALLEST.height;
    if (dragged && big) void look(area!);
    else end();
  }

  /** The pointer was taken away in the middle of a drag. */
  function lost() {
    press = null;
    if (dragging) end();
  }

  async function look(wanted: Area) {
    const mine = ++asked;
    const say = (vi: string): LensText => ({ en: '', vi, area: wanted, rows: 2, heading: false });
    waiting = true;
    const slow = setTimeout(() => mine === asked && (texts = [say(WAITING)]), SAY_WAIT_MS);
    const k = held.width / LAYER.width;
    let answer: Answer;
    let cut = { left: 0, top: 0 };
    try {
      const part = cutOut(held, { left: wanted.left * k, top: wanted.top * k, right: wanted.right * k, bottom: wanted.bottom * k });
      cut = part;
      answer = await translateArea(game, part.grey, part.area);
    } catch (e) {
      answer = { found: [], problem: errorText(e) };
    }
    clearTimeout(slow);
    if (mine !== asked) return;
    waiting = false;
    const found = answer.found.map(({ area, ...text }): LensText => ({
      ...text,
      area: { left: (area.left + cut.left) / k, top: (area.top + cut.top) / k, right: (area.right + cut.left) / k, bottom: (area.bottom + cut.top) / k },
    }));
    const message = answer.problem ?? (found.length ? null : NOTHING);
    texts = message ? [...found, say(message)] : found;
  }

  /** The area from before, and its answer. */
  function forget() {
    if (waiting) void cancelLookup().catch(() => {});
    asked++;
    waiting = false;
    texts = [];
    area = null;
  }

  function end() {
    if (!open) return;
    press = null;
    dragging = false;
    forget();
    open = false;
    keys()?.unlock?.();
  }

  /** Not in TypeScript's own types. */
  const keys = () => (navigator as { keyboard?: { lock?(keys: string[]): Promise<void>; unlock?(): void } }).keyboard;

  // The dots stand around the area, and run while the answer is made.
  $effect(() => {
    const context = dots.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, LAYER.width, layerHeight);
    if (!area) return;
    const { left, top, right, bottom } = area;
    const style = getComputedStyle(dots);
    const [bright, dim] = ['--gold-bright', '--gold-deep'].map((name) => style.getPropertyValue(name));
    const along = (from: number, to: number) => {
      const many = Math.max(1, Math.round(Math.abs(to - from) / DOT.every));
      return Array.from({ length: many }, (_, n) => from + ((to - from) * n) / many);
    };
    const around = [
      ...along(left, right).map((x) => [x, top]),
      ...along(top, bottom).map((y) => [right, y]),
      ...along(right, left).map((x) => [x, bottom]),
      ...along(bottom, top).map((y) => [left, y]),
    ];
    const run = waiting && !reducedMotion();
    let next = 0;
    const draw = (t: number) => {
      around.forEach(([x, y], n) => {
        context.fillStyle = run && (((n - t / 28) % 34) + 34) % 34 >= 17 ? dim : bright;
        context.fillRect(Math.round(x - DOT.size / 2), Math.round(y - DOT.size / 2), DOT.size, DOT.size);
      });
      if (run) next = requestAnimationFrame(draw);
    };
    draw(0);
    return () => cancelAnimationFrame(next);
  });

  onMount(() => {
    const stop = new AbortController();
    const on = <E extends Event>(target: EventTarget, type: string, listen: (e: E) => void, capture = false) =>
      target.addEventListener(type, listen as EventListener, { signal: stop.signal, capture });
    on(video, 'pointerdown', pressed);
    on(video, 'pointermove', moved);
    on(video, 'pointerup', lifted);
    on(video, 'pointercancel', lost);
    on(video, 'lostpointercapture', lost);
    on(video, 'click', (e) => {
      if (swallow) e.stopImmediatePropagation();
      swallow = false;
    }, true);
    // Another picture, or none: the held one is over.
    for (const type of ['emptied', 'resize']) on(video, type, end);
    on(document, 'fullscreenchange', end);
    on(document, 'visibilitychange', end);
    // Before the stage hears it, so the panel beside the game stays.
    on<KeyboardEvent>(window, 'keydown', (e) => {
      if (!open || e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      end();
    }, true);
    on(document.fonts ?? new EventTarget(), 'loadingdone', () => fonts++);
    return () => {
      stop.abort();
      end();
    };
  });
</script>

<div
  class="layer"
  class:open
  style:left="{box.left}px"
  style:top="{box.top}px"
  style:width="{LAYER.width}px"
  style:height="{layerHeight}px"
  style:transform="scale({box.width / LAYER.width})"
>
  <canvas class="held" bind:this={held}></canvas>
  {#if open && area}
    <div
      class="area" class:over={placed.over}
      style:left="{area.left}px" style:top="{area.top}px" style:width="{area.right - area.left}px" style:height="{area.bottom - area.top}px"
    ></div>
  {/if}
  <canvas class="dots" width={LAYER.width} height={layerHeight} bind:this={dots}></canvas>
  <p class="text probe" bind:this={probe} aria-hidden="true"></p>
  {#if open}
    <div role="status">
      {#each placed.texts as t, n (n + t.vi)}
        <p
          class="text" class:heading={t.heading} class:ours={t.ours} lang={t.ours ? 'en' : 'vi'}
          style:left="{t.left}px" style:top="{t.top}px" style:width="{t.width}px" style:font-size="{t.size}px" style:text-align={t.align}
        >{t.vi}</p>
      {/each}
    </div>
  {/if}
</div>

<style>
  .layer { position: absolute; visibility: hidden; transform-origin: 0 0; pointer-events: none; overflow: hidden; }
  .open { visibility: visible; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
  /* Its shadow is the dark around it; the layer cuts that off at the picture's edge. */
  .area { position: absolute; box-shadow: 0 0 0 2000px var(--lens-dark); animation: come var(--dur-hover) ease-out; }
  .over { background: var(--lens-dark); }
  .text {
    position: absolute; margin: 0; font: 700 42px/1.15 var(--font); color: var(--subtitle-ink); text-wrap: pretty; animation: come 300ms ease-out;
    text-shadow: 0 1px 2px rgb(var(--subtitle-shadow)), 0 0 5px rgb(var(--subtitle-shadow)), 0 0 11px rgb(var(--subtitle-shadow)), 0 2px 20px rgb(var(--subtitle-shadow));
  }
  .heading { color: var(--gold-bright); }
  .ours { color: var(--subtitle-mark); font-weight: 500; }
  .probe { visibility: hidden; animation: none; }
  @keyframes come { from { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .area, .text { animation: none; } }
</style>
