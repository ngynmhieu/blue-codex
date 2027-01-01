<script lang="ts">
  /**
   * The link to a game's page, drawn as a gold plate that says "Open" (openButton.ts). It
   * lights up while it is pointed at or reached with the keyboard, and goes down while the
   * mouse button is pressed on it. The link is exactly the plate; the room around the
   * drawing hangs over it and cannot be clicked.
   */
  import DitherIcon from '$lib/shared/ui/DitherIcon.svelte';
  import { ROOM, openPlate, plateSize } from './openButton';

  let { href, label, cell, small }: {
    href: string;
    /** The link's whole name, such as "Open <title>". */
    label: string;
    /** The size of a cell in CSS pixels. */
    cell: number;
    /** For a small window. */
    small: boolean;
  } = $props();

  // Kept apart: the pointer leaving must not dim a button that has the keyboard.
  let pointed = $state(false);
  let focused = $state(false);
  let down = $state(false);
  const plate = $derived(plateSize(cell, small));
  const drawing = $derived({ w: plate.w + 2 * ROOM, h: plate.h + 2 * ROOM });
  const picture = $derived(openPlate(plate, down));
  const release = () => (down = false);
</script>

<a
  class="open"
  {href}
  aria-label={label}
  style:width="{plate.w * cell}px"
  style:height="{plate.h * cell}px"
  style:--room="{ROOM * cell}px"
  onmouseenter={() => (pointed = true)}
  onmouseleave={() => (pointed = false)}
  onfocus={(e) => (focused = e.currentTarget.matches(':focus-visible'))}
  onblur={() => (focused = false)}
  onpointerdown={(e) => (down = e.button === 0)}
  onpointerup={release}
  onpointerleave={release}
  onpointercancel={release}
>
  <!-- DitherIcon reads its size only once. -->
  {#key `${cell} ${small}`}
    <DitherIcon {picture} lit={pointed || focused} size={drawing} {cell} edge={false} />
  {/key}
</a>

<style>
  /* flow-root keeps the drawing's negative margin from moving the link itself. */
  .open { display: flow-root; cursor: var(--pointer-sword, pointer); }
  /* Outside the room around the plate, where the lit dots are. */
  .open:focus-visible { outline: 2px solid var(--gold); outline-offset: var(--room); }
  .open > :global(canvas) { margin: calc(-1 * var(--room)); pointer-events: none; }
</style>
