<script lang="ts">
  import '../lib/styles/app.css';
  import Nav from '$lib/components/Nav.svelte';
  import { page } from '$app/state';

  let { children } = $props();

  const active = $derived.by(() => {
    const p = page.url.pathname;
    if (p.startsWith('/prepare')) return 'prepare';
    if (p.startsWith('/play')) return 'play';
    if (p.startsWith('/settings')) return 'settings';
    return 'library';
  });
</script>

<Nav {active} />
{@render children()}
