<script lang="ts">
  /**
   * The page transition (the only one in the app). A canvas of night-coloured cells
   * covers everything under the title bar (from `--titlebar-h` down; the bar stays put)
   * over 225 ms, lets SvelteKit swap the page underneath, then uncovers over 225 ms
   * once the navigation is complete. It lives in the layout so it
   * outlives the page being left. A navigation that starts mid-way jumps to fully covered
   * and only the latest uncover runs. The cell count is rounded up, so the cells reach
   * the right and bottom edges (the overlay clips the overhang). With reduced motion it
   * does nothing.
   */
  import { onMount } from 'svelte';
  import { onNavigate } from '$app/navigation';
  import { cellLayout, coverAmount, readPalette, reducedMotion } from '$lib/shared/dither';

  const HALF_MS = 225;
  const CELL_PX = 4;

  let canvas: HTMLCanvasElement;
  let state = $state<'idle' | 'covering' | 'covered' | 'uncovering'>('idle');

  let progress = 0;
  let token = 0;
  let raf = 0;
  let image: ImageData | null = null;
  let cells = { w: 0, h: 0 };

  function size() {
    const dpr = window.devicePixelRatio || 1;
    const c = cellLayout(window.innerWidth, window.innerHeight, dpr, CELL_PX, 'cover');
    cells = { w: c.w, h: c.h };
    canvas.width = c.w;
    canvas.height = c.h;
    canvas.style.width = `${c.cssW}px`;
    canvas.style.height = `${c.cssH}px`;
    image = c.w && c.h ? (canvas.getContext('2d')?.createImageData(c.w, c.h) ?? null) : null;
  }

  function paint() {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (!image) size();
    if (!image) return;
    const [r, g, b] = readPalette('night')[0];
    const { w, h } = cells;
    const px = image.data;
    let i = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        px[i] = r;
        px[i + 1] = g;
        px[i + 2] = b;
        px[i + 3] = coverAmount(progress, x, y, w) ? 255 : 0;
        i += 4;
      }
    }
    ctx.putImageData(image, 0, 0);
  }

  /** Moves `progress` to `to` over HALF_MS (scaled to the distance); false if superseded. */
  function animate(to: number, mine: number): Promise<boolean> {
    cancelAnimationFrame(raf);
    const from = progress;
    const ms = HALF_MS * Math.abs(to - from);
    const t0 = performance.now();
    return new Promise((resolve) => {
      const step = () => {
        if (mine !== token) return resolve(false);
        const k = ms === 0 ? 1 : Math.min(1, (performance.now() - t0) / ms);
        progress = from + (to - from) * k;
        paint();
        if (k < 1) raf = requestAnimationFrame(step);
        else resolve(true);
      };
      step();
    });
  }

  // onNavigate must be registered during component init.
  onNavigate((navigation) => {
    if (reducedMotion()) return;
    const mine = ++token;
    const running = state !== 'idle';
    state = 'covering';
    const covered = running
      ? (progress = 1, paint(), Promise.resolve(true))
      : animate(1, mine);
    return covered.then(async (ok) => {
      if (!ok) return; // a newer navigation took over; it resolves itself
      state = 'covered';
      // Uncover whether the navigation completes or fails/aborts.
      const uncover = async () => {
        if (mine !== token) return;
        state = 'uncovering';
        if (await animate(0, mine)) state = 'idle';
      };
      navigation.complete.then(uncover, uncover);
    });
  });

  onMount(() => {
    const onResize = () => {
      image = null;
      if (state !== 'idle') paint();
    };
    window.addEventListener('resize', onResize);
    return () => {
      token++;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  });
</script>

<div class="overlay" data-state={state} aria-hidden="true">
  <canvas bind:this={canvas}></canvas>
</div>

<style>
  .overlay { position: fixed; inset: var(--titlebar-h) 0 0 0; z-index: 1000; pointer-events: none; overflow: hidden; }
  .overlay[data-state='idle'] { visibility: hidden; }
  canvas { position: absolute; left: 0; top: 0; display: block; image-rendering: pixelated; }
</style>
