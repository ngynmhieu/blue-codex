<script lang="ts">
  /** One small dithered picture (buttons.ts) that acts out what its button does while it is `lit`. */
  import { onMount } from 'svelte';
  import { readPalette, reducedMotion } from '$lib/shared/dither';
  import { CELLS, cells, type Picture } from './buttons';

  let { picture, lit, size = CELLS, cell = 3, edge = true }: {
    picture: Picture;
    lit: boolean;
    /** Its size in cells. */
    size?: { w: number; h: number };
    /** The size of a cell in pixels. */
    cell?: number;
    /** A dark edge around it, for a picture that lies on a scene. */
    edge?: boolean;
  } = $props();

  /** About how long it takes to light up. */
  const EASE_MS = 100;

  let canvas: HTMLCanvasElement;
  /** How far it is lit right now. */
  let now = 0;
  let frame = 0;
  let last = 0;
  const goal = $derived(lit ? 1 : 0);

  function draw() {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const palette = readPalette('night');
    const image = ctx.createImageData(size.w, size.h);
    cells(picture, now, size, edge).forEach((t, i) => t >= 0 && image.data.set([...palette[t], 255], i * 4));
    ctx.putImageData(image, 0, 0);
  }

  function step(time: number) {
    const left = goal - now;
    now = reducedMotion() || Math.abs(left) < 0.005 ? goal : now + left * (1 - Math.exp(-Math.min(50, time - last) / EASE_MS));
    last = time;
    draw();
    frame = now === goal ? 0 : requestAnimationFrame(step);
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
    const px = Math.round(cell * dpr) / dpr;
    canvas.style.width = `${size.w * px}px`;
    canvas.style.height = `${size.h * px}px`;
    return () => cancelAnimationFrame(frame);
  });
</script>

<canvas bind:this={canvas} width={size.w} height={size.h} aria-hidden="true"></canvas>

<style>
  canvas { display: block; image-rendering: pixelated; }
</style>
