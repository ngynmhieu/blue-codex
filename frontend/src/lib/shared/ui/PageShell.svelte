<script lang="ts">
  /** The page frame every screen uses: centred, max 1280 px, side padding. */
  import type { Snippet } from 'svelte';

  let { children }: { children: Snippet } = $props();
</script>

<div class="page">{@render children()}</div>

<style>
  .page { box-sizing: border-box; width: 100%; max-width: 1280px; margin: 0 auto; padding: 0 var(--space-12); }
</style>
