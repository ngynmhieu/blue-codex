<script lang="ts">
  import { page } from '$app/state';
  import PageShell from '$lib/shared/ui/PageShell.svelte';
  import { BriefPage } from '$lib/modules/library/pages';
</script>

<PageShell wide>
  <BriefPage id={page.params.id ?? ''} />
</PageShell>
