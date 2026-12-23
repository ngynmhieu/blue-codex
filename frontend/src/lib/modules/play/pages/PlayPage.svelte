<script lang="ts">
  /** Play: the setup, then the game with its subtitles. This page owns the reading session. */
  import { onDestroy } from 'svelte';
  import { errorText } from '$lib/shared/api';
  import PageShell from '$lib/shared/ui/PageShell.svelte';
  import { closePlay, openPlay } from '../api';
  import type { Choice } from '../card';
  import { realDevices } from '../devices';
  import Setup, { type Start } from '../widgets/Setup.svelte';
  import Stage from '../widgets/Stage.svelte';

  const source = realDevices();
  let choice = $state.raw<Choice | null>(null);
  let session = $state<number | null>(null);
  let notice = $state<string | null>(null);
  /** Counts sittings, so a session that opens too late is closed again. */
  let sitting = 0;

  async function start(chosen: Start) {
    const mine = ++sitting;
    choice = chosen.choice;
    notice = null;
    if (!chosen.game) return;
    try {
      const number = await openPlay(chosen.game, chosen.hero);
      if (mine === sitting) session = number;
      else void closePlay(number);
    } catch (e) {
      // The picture and the sound go on without subtitles.
      if (mine === sitting) notice = errorText(e);
    }
  }

  function leave() {
    sitting++;
    if (session !== null) void closePlay(session);
    session = null;
    choice = null;
  }
  onDestroy(leave);
</script>

{#if choice}
  <Stage {source} {choice} {session} {notice} onleave={leave} />
{:else}
  <PageShell><Setup {source} onstart={start} /></PageShell>
{/if}
