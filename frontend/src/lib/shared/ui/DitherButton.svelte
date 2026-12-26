<script lang="ts">
  /**
   * A button that is a small dithered picture (buttons.ts). It lights up while it is
   * pointed at, reached with the keyboard, or `held`. With `word` its label then shows at its right
   * ('always': also when nobody points at it);
   * `pointed` lets the caller show it elsewhere. With `href` it is a link.
   */
  import { onMount } from 'svelte';
  import { readPalette, reducedMotion } from '$lib/shared/dither';
  import { CELLS, cells, type Picture } from './buttons';

  let { picture, label, keys, held = false, word = false, expanded, href, onclick, pointed = $bindable(false) }: {
    picture: Picture;
    label: string;
    /** Its keyboard shortcut. */
    keys?: string;
    held?: boolean;
    word?: boolean | 'always';
    expanded?: boolean;
    href?: string;
    onclick?: () => void;
    pointed?: boolean;
  } = $props();

  /** About how long it takes to light up. */
  const EASE_MS = 100;
  const CELL_PX = 3;

  let canvas: HTMLCanvasElement;
  let lit = 0;
  let frame = 0;
  let last = 0;
  const goal = $derived(pointed || held ? 1 : 0);

  function draw() {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const palette = readPalette('night');
    const image = ctx.createImageData(CELLS.w, CELLS.h);
    cells(picture, lit).forEach((t, i) => t >= 0 && image.data.set([...palette[t], 255], i * 4));
    ctx.putImageData(image, 0, 0);
  }

  function step(now: number) {
    const left = goal - lit;
    lit = reducedMotion() || Math.abs(left) < 0.005 ? goal : lit + left * (1 - Math.exp(-Math.min(50, now - last) / EASE_MS));
    last = now;
    draw();
    frame = lit === goal ? 0 : requestAnimationFrame(step);
  }

  $effect(() => {
    // Another picture (full screen) or another goal.
    void [goal, picture];
    if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(step);
    }
  });

  onMount(() => {
    // Every cell is a whole number of screen pixels, also at 125 %.
    const dpr = window.devicePixelRatio || 1;
    const cell = Math.round(CELL_PX * dpr) / dpr;
    canvas.style.width = `${CELLS.w * cell}px`;
    canvas.style.height = `${CELLS.h * cell}px`;
    return () => cancelAnimationFrame(frame);
  });
</script>

<svelte:element
  this={href ? 'a' : 'button'}
  class="button"
  role={href ? 'link' : 'button'}
  type={href ? undefined : 'button'}
  {href}
  aria-label={label}
  aria-keyshortcuts={keys}
  aria-expanded={expanded}
  {onclick}
  onmouseenter={() => (pointed = true)}
  onmouseleave={() => (pointed = false)}
  onfocus={(e: FocusEvent & { currentTarget: Element }) => (pointed ||= e.currentTarget.matches(':focus-visible'))}
  onblur={() => (pointed = false)}
>
  <canvas bind:this={canvas} width={CELLS.w} height={CELLS.h}></canvas>
  {#if word}<span class:on={pointed || word === 'always'} aria-hidden="true">{label}</span>{/if}
</svelte:element>

<style>
  .button { position: relative; display: grid; place-items: center; width: 66px; height: 60px; padding: 0; border: 0; background: none; cursor: pointer; }
  .button:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; }
  canvas { display: block; image-rendering: pixelated; }
  /* It may lie on any picture, so a dark edge keeps it readable. */
  span { position: absolute; left: calc(100% + 10px); white-space: nowrap; font-family: var(--font-display); font-size: 22px; font-weight: 500; color: var(--ink); text-shadow: 0 0 2px var(--night-000), 0 0 2px var(--night-000), 0 0 3px var(--night-000), 0 0 6px var(--night-000), 0 0 14px var(--night-000); opacity: 0; translate: -8px 0; transition: opacity 200ms, translate 300ms var(--ease-out); pointer-events: none; }
  .on { opacity: 1; translate: none; }
  @media (prefers-reduced-motion: reduce) { span { transition: none; } }
</style>
