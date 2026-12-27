<script lang="ts">
  import { LibraryPage } from '$lib/modules/library/pages';
  import { UpdateLine } from '$lib/modules/update/pages';
</script>

<!-- The Library places its own PageShell: its opening image spans the full width. -->
<LibraryPage>
  {#snippet notice()}<UpdateLine />{/snippet}
</LibraryPage>
