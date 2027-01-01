<script lang="ts">
  /** For cover.test.ts only: `useCover` has to be called while a component initialises. */
  import type { CoverSettings } from '../api';
  import { useCover, type CoverView } from './cover.svelte';

  let { id, cover, onview }: { id: string; cover: CoverSettings | null; onview: (view: CoverView) => void } = $props();

  const view = useCover(
    () => id,
    () => cover,
  );
  // svelte-ignore state_referenced_locally
  onview(view);
</script>
