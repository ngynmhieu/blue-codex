<script lang="ts">
  import '$lib/shared/styles/app.css';
  import TopBar from '$lib/app/TopBar.svelte';
  import ThresholdOverlay from '$lib/app/ThresholdOverlay.svelte';
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import { guardFileDrops } from '$lib/app/fileDrop';

  let { children } = $props();

  // A file dropped outside a drop box must not replace the app (see lib/app/fileDrop.ts).
  onMount(() => guardFileDrops());

  const active = $derived.by(() => {
    const p = page.url.pathname;
    if (p.startsWith('/play')) return 'play';
    return 'library';
  });
</script>

<TopBar {active} />
{@render children()}
<ThresholdOverlay />
