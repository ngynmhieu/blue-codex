<script lang="ts">
  import '$lib/shared/styles/app.css';
  import TopBar from '$lib/app/TopBar.svelte';
  import ThresholdOverlay from '$lib/app/ThresholdOverlay.svelte';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import { guardFileDrops } from '$lib/app/fileDrop';
  import { easeWheel } from '$lib/shared/ui/easedWheel';
  import { usePointers } from '$lib/shared/ui/pointers';

  let { children } = $props();

  /** The one scroll area: everything under the title bar. The window itself never scrolls. */
  let content: HTMLDivElement;

  // A file dropped outside a drop box must not replace the app (see lib/app/fileDrop.ts).
  onMount(() => guardFileDrops());
  // Mouse-wheel notches glide instead of jumping (see lib/shared/ui/easedWheel.ts).
  onMount(() => easeWheel(content));
  // The app's own mouse, on every page, the setup window too.
  onMount(() => usePointers(document.documentElement));

  // The window no longer scrolls, so SvelteKit's own scroll handling (reset to the top,
  // restore on back/forward) misses the content box: every new page starts at its top.
  // Focus goes to the box too, so PageDown, Space and the arrows scroll the page at
  // start-up and after a title-bar link was clicked.
  afterNavigate(() => {
    if (!content) return;
    content.scrollTo?.(0, 0);
    content.focus({ preventScroll: true });
  });
</script>

<div class="frame">
  <!-- The setup program's one screen has its own Close button. -->
  {#if page.url.pathname !== '/setup'}<TopBar />{/if}
  <div class="content" tabindex="-1" bind:this={content}>
    {@render children()}
  </div>
</div>
<ThresholdOverlay />

<style>
  .frame { display: flex; flex-direction: column; height: 100vh; }
  .content { flex: 1; min-height: 0; overflow-y: auto; }
  /* Focused only from code (tabindex -1, never by Tab), so no ring; controls inside keep theirs. */
  .content:focus { outline: none; }
</style>
