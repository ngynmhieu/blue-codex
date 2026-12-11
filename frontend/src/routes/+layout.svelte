<script lang="ts">
  import '$lib/shared/styles/app.css';
  import TopBar from '$lib/app/TopBar.svelte';
  import ThresholdOverlay from '$lib/app/ThresholdOverlay.svelte';
  import { page } from '$app/state';

  let { children } = $props();

  const active = $derived.by(() => {
    const p = page.url.pathname;
    if (p.startsWith('/play')) return 'play';
    return 'library';
  });
</script>

<TopBar {active} />
{@render children()}
<ThresholdOverlay />
