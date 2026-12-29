<script lang="ts">
  import { LibraryPage } from '$lib/modules/library/pages';
  import { UpdateRibbon } from '$lib/modules/update/pages';

  /** The update's ribbon lies in the book: it is the gold thing then. */
  let ribbon = $state(false);
</script>

<!-- The Library places its own PageShell: its opening image spans the full width. -->
<LibraryPage goldLine={!ribbon}>
  {#snippet notice()}<UpdateRibbon bind:shown={ribbon} />{/snippet}
</LibraryPage>
