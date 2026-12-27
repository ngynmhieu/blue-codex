<script lang="ts">
  /** A panel that stands beside the game, uncovered by dither cells. One is open at a time. */
  import { onMount, type Snippet } from 'svelte';
  import { reducedMotion, wipe, type Wipe } from '$lib/shared/dither';

  let { title, open, covered = false, children }: {
    title: string;
    open: boolean;
    /** Another panel opens over this one, so this one leaves only when it cannot be seen. */
    covered?: boolean;
    children: Snippet;
  } = $props();

  const UNCOVER_MS = 460;

  let panel: HTMLElement;
  let canvas: HTMLCanvasElement;
  let cover: Wipe | undefined;

  $effect(() => {
    if (!open) {
      // What was still being written counts too.
      if (panel.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    } else if (!reducedMotion() && canvas.getContext('2d')) {
      cover?.resize();
      cover?.cover();
      void cover?.move(0);
    }
  });

  onMount(() => {
    cover = wipe(canvas, UNCOVER_MS, () => ({ width: panel.clientWidth, height: panel.clientHeight }), () => true);
    return () => cover?.stop();
  });
</script>

<aside aria-label={title} class:open class:covered inert={!open} bind:this={panel}>
  <div class="inside">
    <h2>{title}</h2>
    {@render children()}
  </div>
  <canvas bind:this={canvas} aria-hidden="true"></canvas>
</aside>

<style>
  aside { position: absolute; inset: 0 0 0 auto; width: var(--side); background: var(--night-100); font-family: var(--font-display); font-size: 22px; font-weight: 500; line-height: 1.36; overflow: hidden; visibility: hidden; translate: 100% 0; transition: translate 420ms var(--ease-out), visibility 0s 420ms; }
  aside.open { z-index: 1; visibility: visible; translate: none; transition-delay: 0s; }
  aside.covered { transition: translate 0s 420ms, visibility 0s 420ms; }
  .inside { height: 100%; padding: 26px 44px 26px 40px; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--lapis) transparent; }
  h2 { margin: 0 0 22px; font-family: inherit; font-size: 40px; font-weight: 400; line-height: 1.1; color: var(--ink); }
  canvas { position: absolute; left: 0; top: 0; image-rendering: pixelated; pointer-events: none; }
  @media (prefers-reduced-motion: reduce) { aside, aside.covered { transition: none; } }
</style>
