<script lang="ts">
  /**
   * A chapter's numeral as a lamp: `light` is where its gold should stand (0 dark,
   * 1 full), and the light rises or sinks to it. At once under reduced motion.
   */
  import { onMount } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { Tween } from 'svelte/motion';
  import { DitherCanvas, NUMERAL, diamond, lamp, letters, reducedMotion, type Shape } from '$lib/shared/dither';

  let { numeral, light }: { numeral: string; light: number } = $props();

  let shape = $state.raw<Shape>(() => false);
  // svelte-ignore state_referenced_locally (it starts lit or dark, without rising)
  const level = new Tween(light, { easing: cubicOut });
  $effect(() => void level.set(light, { duration: reducedMotion() ? 0 : 700 }));

  onMount(() => {
    let gone = false;
    const draw = () => {
      if (!gone) shape = numeral ? letters(numeral) : diamond;
    };
    if (document.fonts) document.fonts.load(NUMERAL.font, numeral || 'I').then(draw, draw);
    else draw();
    return () => {
      gone = true;
    };
  });
</script>

<span class="mark" style:width="{NUMERAL.width}px" style:height="{NUMERAL.height}px">
  <DitherCanvas scene={lamp(shape, level.current)} cellPx={3} ground="night" />
</span>

<style>
  .mark { position: relative; display: block; margin-left: -6px; overflow: hidden; }
</style>
