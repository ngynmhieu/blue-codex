<script lang="ts">
  // A game's page is the Library's, with Play's part placed in it here, so the two
  // modules do not know each other's screens.
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { GamePage } from '$lib/modules/library/pages';
  import { PlayEntry } from '$lib/modules/play/pages';

  const id = $derived(page.params.id ?? '');
  let entry = $state<PlayEntry>();
</script>

<GamePage {id} onupdatetext={() => void entry?.updateText()}>
  {#snippet play()}
    {#key id}<PlayEntry bind:this={entry} game={id} onplay={() => void goto(`/play/${id}`)} />{/key}
  {/snippet}
</GamePage>
