<script lang="ts">
  // Development only, like /dev/icons: elsewhere it goes home.
  import { goto } from '$app/navigation';
  import { FakeGamePage } from '$lib/modules/play/pages';
  import { onMount } from 'svelte';

  const dev = import.meta.env.DEV;
  onMount(() => {
    if (!dev) void goto('/');
  });
</script>

{#if dev}<FakeGamePage />{/if}
