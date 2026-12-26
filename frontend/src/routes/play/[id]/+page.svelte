<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { PlayPage } from '$lib/modules/play/pages';

  const id = page.params.id ?? '';
</script>

<PlayPage game={id} onleave={() => void goto(`/games/${id}`, { replaceState: true })} />
