<script lang="ts">
  /**
   * The gold gloss: a 2-cell-high dithered gold rule that writes itself from the centre
   * outward over 900 ms when `active` turns true (all at once with reduced motion), and
   * clears when it turns false. `data-progress` (0..1) reports how far it has grown.
   */
  import { onMount } from 'svelte';
  import { BAYER8, cellLayout, readPalette, reducedMotion } from '$lib/shared/dither';

  let { active, width = '100%' }: { active: boolean; width?: string } = $props();

  const GROW_MS = 900;
  const CELL_PX = 4;
  const ROWS = 2;

  let wrap: HTMLDivElement;
  let canvas: HTMLCanvasElement;
  let progress = $state(0);
  let cellsW = 0;
  let redraw: () => void = () => {};

  onMount(() => {
    const ctx = canvas.getContext('2d');
    let image: ImageData | null = null;
    redraw = () => {
      if (!ctx || !image) return;
      const [r, g, b] = readPalette('night')[2];
      const px = image.data;
      let i = 0;
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < cellsW; x++) {
          const edge = progress - Math.abs(x / cellsW - 0.5) * 2;
          const L = edge > 0 ? Math.min(1, edge * 6 + 0.2) : 0;
          px[i] = r;
          px[i + 1] = g;
          px[i + 2] = b;
          px[i + 3] = L > BAYER8[y & 7][x & 7] ? 255 : 0;
          i += 4;
        }
      }
      ctx.putImageData(image, 0, 0);
    };
    const resize = (cssW: number) => {
      const dpr = window.devicePixelRatio || 1;
      const c = cellLayout(cssW, 1, dpr, CELL_PX);
      cellsW = c.w;
      canvas.width = c.w;
      canvas.height = ROWS;
      canvas.style.width = `${c.cssW}px`;
      canvas.style.height = `${(ROWS * CELL_PX) / dpr}px`;
      image = ctx && c.w ? ctx.createImageData(c.w, ROWS) : null;
      redraw();
    };
    const ro =
      typeof ResizeObserver === 'function'
        ? new ResizeObserver((e) => resize(e[0].contentRect.width))
        : null;
    ro?.observe(wrap);
    resize(wrap.clientWidth);
    return () => ro?.disconnect();
  });

  $effect(() => {
    const on = active;
    let raf = 0;
    if (!on) {
      progress = 0;
    } else if (reducedMotion()) {
      progress = 1;
    } else {
      const t0 = performance.now();
      const step = () => {
        const p = Math.min(1, (performance.now() - t0) / GROW_MS);
        progress = p; // written only: the effect must depend on `active` alone
        if (p < 1) raf = requestAnimationFrame(step);
      };
      step();
    }
    return () => cancelAnimationFrame(raf);
  });

  $effect(() => {
    void progress;
    redraw();
  });
</script>

<div class="gloss" bind:this={wrap} style:width data-progress={progress}>
  <canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
  .gloss { display: block; max-width: 100%; line-height: 0; }
  canvas { display: block; margin: 0 auto; image-rendering: pixelated; }
</style>
