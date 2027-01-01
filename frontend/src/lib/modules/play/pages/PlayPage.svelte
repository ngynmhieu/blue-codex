<script lang="ts">
  /**
   * The game with its subtitles, at once: the game's page has already chosen the card
   * and the hero's name (settings.ts). This page owns the reading session
   * and saves what the settings beside the game change.
   */
  import { onMount } from 'svelte';
  import { errorText } from '$lib/shared/api';
  import { checkPlay, closePlay, openPlay } from '../api';
  import { realDevices } from '../devices';
  import { loadSettings, saveSettings } from '../settings';
  import Stage from '../widgets/Stage.svelte';

  let { game, onleave }: { game: string; onleave: () => void } = $props();

  const source = realDevices();
  const { choice, heroes } = loadSettings();
  let session = $state<number | null>(null);
  let notice = $state<string | null>(null);
  /** The hero's name in the game's text; null when no translation can use another one. */
  let scriptHero = $state<string | null>(null);
  let yours = $derived(heroes[game] ?? '');
  const hero = $derived(scriptHero && (yours || scriptHero));

  let gone = false;
  let latest = 0;
  /** Rust keeps only the newest session, so another name just opens a new one. */
  async function openSession() {
    const mine = ++latest;
    session = null;
    try {
      const number = await openPlay(game, yours || null);
      if (gone) void closePlay(number);
      else if (mine === latest) session = number;
    } catch (e) {
      // The picture and the sound go on without subtitles.
      if (!gone && mine === latest) notice = errorText(e);
    }
  }

  function rename(name: string) {
    if (name === hero || name === yours) return;
    yours = name;
    saveSettings({ heroes: { ...loadSettings().heroes, [game]: name } });
    void openSession();
  }

  onMount(() => {
    // Opened by its address, before any card was chosen: the game's page asks for it.
    if (!choice) return onleave();
    void openSession();
    checkPlay(game).then(
      (check) => (scriptHero = check.translated ? check.hero_name : null),
      () => {},
    );
    return () => {
      gone = true;
      if (session !== null) void closePlay(session);
    };
  });
</script>

{#if choice}<Stage {source} {choice} {session} {game} {notice} {hero} {onleave} onpick={(choice) => saveSettings({ choice })} onhero={rename} />{/if}
