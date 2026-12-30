<script lang="ts">
  /** A box on a `Paper` that is drawn into the page's picture. It fills its parent, and shows nothing itself. */
  import { onMount } from 'svelte';
  import { getPaper } from './context';
  import type { DrawArt } from './paint';

  let { draw }: { draw: DrawArt } = $props();

  const paper = getPaper();
  let el: HTMLSpanElement;
  let changed = () => {};

  onMount(() => {
    const on = paper.add({ el, draw: (g, w, h) => draw(g, w, h) });
    changed = on.changed;
    return on.remove;
  });
  $effect(() => {
    void draw;
    changed();
  });
</script>

<span bind:this={el} aria-hidden="true"></span>

<style>
  span { position: absolute; inset: 0; pointer-events: none; }
</style>
