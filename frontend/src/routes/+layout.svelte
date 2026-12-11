<script lang="ts">
  import '$lib/shared/styles/app.css';
  import Nav from '$lib/app/Nav.svelte';
  import { page } from '$app/state';

  let { children } = $props();

  const active = $derived.by(() => {
    const p = page.url.pathname;
    if (p.startsWith('/play')) return 'play';
    return 'library';
  });
</script>

<Nav {active} />
{@render children()}
