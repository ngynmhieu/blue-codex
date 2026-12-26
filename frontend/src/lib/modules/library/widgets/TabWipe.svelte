<script lang="ts">
  /**
   * The change from one tab to the next, like the change of a page but only below the
   * tabs: night cells cover the old content in the direction of travel, `swap` runs
   * unseen, and the cells uncover the new content. At once under reduced motion.
   */
  import { onMount } from 'svelte';
  import { reducedMotion, wipe, type Wipe } from '$lib/shared/dither';

  const HALF_MS = 170;

  let canvas: HTMLCanvasElement;
  let cells: Wipe;
  let back = false;
  let latest = 0;
  let area = $state<{ left: number; top: number; width: number; height: number } | null>(null);

  /** `over` is what changes; only its part on the screen, below `below`, is covered. */
  export async function run(swap: () => void, over: HTMLElement, below: HTMLElement, backwards: boolean) {
    const mine = ++latest;
    if (reducedMotion() || !canvas.getContext('2d')) return swap();
    const main = over.closest('main')!.getBoundingClientRect();
    const top = Math.max(over.getBoundingClientRect().top, below.getBoundingClientRect().bottom);
    area = { left: main.left, top, width: main.width, height: Math.max(0, innerHeight - top) };
    back = backwards;
    cells.resize();
    // A newer change takes over, and does the swap for both.
    if (!(await cells.move(1))) return;
    swap();
    if ((await cells.move(0)) && mine === latest) area = null;
  }

  onMount(() => {
    cells = wipe(canvas, HALF_MS, () => area ?? { width: 0, height: 0 }, () => back);
    return () => cells.stop();
  });
</script>

<div class="wipe" aria-hidden="true" hidden={!area} style:left="{area?.left}px" style:top="{area?.top}px" style:width="{area?.width}px" style:height="{area?.height}px">
  <canvas bind:this={canvas}></canvas>
</div>

<style>
  .wipe { position: fixed; z-index: 3; overflow: hidden; pointer-events: none; }
  canvas { display: block; image-rendering: pixelated; }
</style>
