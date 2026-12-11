<script lang="ts">
  /** The page frame every screen uses: centred, max 1280 px (1440 when `wide`), side padding. */
  import type { Snippet } from 'svelte';

  let { children, wide = false }: { children: Snippet; wide?: boolean } = $props();
</script>

<div class="page" class:wide>{@render children()}</div>

<style>
  .page { box-sizing: border-box; width: 100%; max-width: 1280px; margin: 0 auto; padding: 0 var(--space-12); }
  .page.wide { max-width: 1440px; }
</style>
