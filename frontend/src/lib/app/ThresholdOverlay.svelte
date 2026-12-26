<script lang="ts">
  /**
   * The page transition. A canvas of night-coloured cells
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
  import { reducedMotion, wipe, type Wipe } from '$lib/shared/dither';

  const HALF_MS = 225;

  let canvas: HTMLCanvasElement;
  let state = $state<'idle' | 'covering' | 'covered' | 'uncovering'>('idle');

  let cells: Wipe;
  let latest = 0;

  // onNavigate must be registered during component init.
  onNavigate((navigation) => {
    if (reducedMotion()) return;
    const mine = ++latest;
    const running = state !== 'idle';
    state = 'covering';
    const covered = running
      ? (cells.cover(), Promise.resolve(true))
      : cells.move(1);
    return covered.then(async (ok) => {
      if (!ok) return; // a newer navigation took over; it resolves itself
      state = 'covered';
      // Uncover whether the navigation completes or fails/aborts.
      const uncover = async () => {
        if (mine !== latest) return;
        state = 'uncovering';
        if (await cells.move(0)) state = 'idle';
      };
      navigation.complete.then(uncover, uncover);
    });
  });

  onMount(() => {
    cells = wipe(canvas, HALF_MS, () => ({ width: window.innerWidth, height: window.innerHeight }));
    const onResize = () => cells.resize();
    window.addEventListener('resize', onResize);
    return () => {
      latest++;
      cells.stop();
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
