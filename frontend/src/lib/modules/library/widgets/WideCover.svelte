<script lang="ts">
  /**
   * The game's cover across the whole window. A tall poster does not fit, so the
   * picture can be dragged up and down (or moved with the arrow keys) to choose the
   * band that shows. A game without a cover shows the crest, without gold.
   */
  import { DitherCanvas, bandShare, crest, intoNight, wideCover, withoutGold, type Scene } from '$lib/shared/dither';

  let {
    map,
    top,
    onmove,
    onmoved,
  }: {
    map: { bytes: Uint8Array; gold: number } | null;
    /** 0 shows the top of the cover, 1 its bottom. */
    top: number;
    onmove: (top: number) => void;
    /** The picture was put somewhere: the time to remember it. */
    onmoved: () => void;
  } = $props();

  const quiet = withoutGold(crest);
  /** The crest, drawn high enough that its shield is whole before the night begins. */
  const noCover: Scene = (x, y, t, light, a) => quiet(x, 0.22 + y * 0.72, t, light, a / 0.72) * intoNight(y * 0.8);

  const band = $derived(map && wideCover(map.bytes, map.gold));
  const scene = $derived(band ? band(top) : noCover);

  let art = $state<HTMLDivElement>()!;
  let last: number | null = null;
  const to = (v: number) => onmove(Math.min(1, Math.max(0, v)));

  function drag(e: PointerEvent) {
    if (last === null) return;
    const { width, height } = art.getBoundingClientRect();
    // How far the whole picture can travel: its hidden part.
    const travel = height / bandShare(width / height) - height;
    if (travel > 0) to(top - (e.clientY - last) / travel);
    last = e.clientY;
  }
  function drop() {
    if (last !== null) onmoved();
    last = null;
  }
  function onkeydown(e: KeyboardEvent) {
    const step = { ArrowUp: -0.03, ArrowDown: 0.03 }[e.key];
    if (!step) return;
    e.preventDefault();
    to(top + step);
    onmoved();
  }
</script>

{#if map}
  <div
    class="art own"
    bind:this={art}
    role="slider"
    tabindex="0"
    aria-label="Which part of the cover shows"
    aria-orientation="vertical"
    aria-valuemin="0"
    aria-valuemax="100"
    aria-valuenow={Math.round(top * 100)}
    title="Drag to move the picture"
    onpointerdown={(e) => {
      last = e.clientY;
      art.setPointerCapture?.(e.pointerId);
    }}
    onpointermove={drag}
    onpointerup={drop}
    onpointercancel={drop}
    {onkeydown}
  >
    <DitherCanvas {scene} cellPx={2} ground="night" lantern />
  </div>
{:else}
  <div class="art"><DitherCanvas {scene} cellPx={2} ground="night" /></div>
{/if}

<style>
  .art { position: relative; height: clamp(300px, 31vw, 520px); overflow: hidden; background: var(--night-100); }
  .own { cursor: var(--pointer-hand, grab); touch-action: none; }
  .own:active { cursor: var(--pointer-hand, grabbing); }
  .own:focus-visible { outline: 2px solid var(--gold); outline-offset: -2px; }
</style>
