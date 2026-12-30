<script lang="ts">
  // For StampPage.test.ts: both pages of a spread, on paper.
  import { Paper } from '$lib/shared/paper';
  import StampPage, { type Shelf } from './StampPage.svelte';

  let { shelf, spread = 1 }: { shelf: Shelf; spread?: number } = $props();
</script>

{#each ['L', 'R'] as const as side (side)}
  <Paper width={600} height={700} cell={2} onpaint={() => {}}><StampPage {shelf} {spread} {side} /></Paper>
{/each}
