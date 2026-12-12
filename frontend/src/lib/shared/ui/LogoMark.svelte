<script lang="ts" module>
  /** Cells a side the logo is rasterised at: one per CSS pixel up to 64, never more than 64. */
  export function gridFor(size: number): number {
    return Math.min(size, 64);
  }
</script>

<script lang="ts">
  /**
   * The Blue Codex brand mark: the dithered codex logo (dither/logo.ts and the
   * `codexLogo` scene), lit by the Lantern, in a square box `size` CSS pixels a side.
   * It is rasterised at `gridFor(size)` cells and drawn with `cellPx = size / grid`
   * (1 up to 64 px; use a multiple of 64 above that, up to 256). The serif B needs the
   * bundled Cormorant Garamond, so the parts are rasterised again once the font loads.
   * Its gold is brand chrome, exempt from the one-gold-thing rule.
   */
  import { onMount } from 'svelte';
  import { DitherCanvas, LOGO_LETTER, codexLogo, rasterizeLogoParts } from '$lib/shared/dither';

  let { size }: { size: number } = $props();

  /** Bumped when the font has loaded, so the parts are drawn again with the real B. */
  let fontReady = $state(0);

  const grid = $derived(gridFor(size));
  const cellPx = $derived(Math.min(4, Math.max(1, Math.round(size / grid))) as 1 | 2 | 3 | 4);
  const scene = $derived.by(() => {
    void fontReady;
    return codexLogo(rasterizeLogoParts(grid));
  });

  onMount(() => {
    let live = true;
    document.fonts
      ?.load(LOGO_LETTER.font, LOGO_LETTER.text)
      .then(() => {
        if (live) fontReady++;
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  });
</script>

<span class="logo-mark" style:width="{size}px" style:height="{size}px">
  <DitherCanvas {scene} {cellPx} ground="night" lantern label="Blue Codex" />
</span>

<style>
  .logo-mark {
    position: relative;
    display: inline-block;
    flex: none;
    overflow: hidden;
  }
</style>
