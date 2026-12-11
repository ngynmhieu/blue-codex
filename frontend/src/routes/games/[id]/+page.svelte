<script lang="ts">
  import { page } from '$app/state';
  import { BriefPage } from '$lib/modules/library/pages';
</script>

<BriefPage id={page.params.id ?? ''} />
