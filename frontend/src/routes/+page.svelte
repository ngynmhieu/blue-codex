<script lang="ts">
  import { navigating } from '$app/state';
  import { LibraryPage } from '$lib/modules/library/pages';
  import { UpdateComet } from '$lib/modules/update/pages';
</script>

<LibraryPage>
  {#snippet notice()}<UpdateComet leaving={!!navigating.to} />{/snippet}
</LibraryPage>
