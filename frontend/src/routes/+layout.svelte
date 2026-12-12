<script lang="ts">
  import '$lib/shared/styles/app.css';
  import TopBar from '$lib/app/TopBar.svelte';
  import ThresholdOverlay from '$lib/app/ThresholdOverlay.svelte';
  import { page } from '$app/state';
  import { afterNavigate } from '$app/navigation';
  import { onMount } from 'svelte';
  import { guardFileDrops } from '$lib/app/fileDrop';
  import { easeWheel } from '$lib/shared/ui/easedWheel';

  let { children } = $props();

  /** The one scroll area: everything under the title bar. The window itself never scrolls. */
  let content: HTMLDivElement;

  // A file dropped outside a drop box must not replace the app (see lib/app/fileDrop.ts).
  onMount(() => guardFileDrops());
  // Mouse-wheel notches glide instead of jumping (see lib/shared/ui/easedWheel.ts).
  onMount(() => easeWheel(content));

  // The window no longer scrolls, so SvelteKit's own scroll handling (reset to the top,
  // restore on back/forward) misses the content box: every new page starts at its top.
  // Focus goes to the box too, so PageDown, Space and the arrows scroll the page at
  // start-up and after a title-bar link was clicked.
  afterNavigate(() => {
    if (!content) return;
    content.scrollTo?.(0, 0);
    content.focus({ preventScroll: true });
  });

  const active = $derived.by(() => {
    const p = page.url.pathname;
    if (p.startsWith('/play')) return 'play';
    return 'library';
  });
</script>

<div class="frame">
  <TopBar {active} />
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
