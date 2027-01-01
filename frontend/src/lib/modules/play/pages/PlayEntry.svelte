<script lang="ts">
  /**
   * Play's part of a game's page: the button, whether the Vietnamese is there, and the
   * card it will use. It asks only what it cannot know: which device is the card, and
   * what the player named the hero. Only a missing card stops Play; everything else
   * costs subtitles, not the game. What was chosen is saved, and the Play page reads it.
   */
  import { onMount, tick } from 'svelte';
  import { errorText } from '$lib/shared/api';
  import { CONSOLE, console } from '$lib/shared/ui/buttons';
  import DitherIcon from '$lib/shared/ui/DitherIcon.svelte';
  import { pickGameFolder } from '$lib/modules/library';
  import { checkPlay, updateGameText, type PlayCheck } from '../api';
  import { choose, plainName, soundOf, type CardSource, type Choice, type Devices } from '../card';
  import { realDevices } from '../devices';
  import { subtitleFonts } from '../fonts';
  import { NOT_ALLOWED } from '../messages';
  import { loadSettings, saveSettings } from '../settings';

  let { game, onplay, source = realDevices() }: { game: string; onplay: () => void; source?: CardSource } = $props();

  const saved = loadSettings();
  let check = $state.raw<PlayCheck | null>(null);
  let textError = $state('');
  let updating = $state(false);
  let hero = $state('');
  let heroField = $state<HTMLInputElement>();
  /** Play was pressed before the hero's name was known. */
  let asking = $state(false);
  let devices = $state.raw<Devices | null>(null);
  let choice = $state.raw<Choice | null>(null);
  let cardError = $state('');
  let starting = $state(false);
  let pointed = $state(false);
  let box: HTMLDivElement;

  const n = (v: number) => v.toLocaleString('en');
  /** Windows shows neither names nor ids until the app has used a camera. */
  const hidden = $derived(!!devices?.video.length && devices.video.every((d) => !d.label));
  const unsure = $derived(!!devices?.video.length && !choice);
  const named = $derived(!!check?.hero_name && !!check.translated);
  /** A script that is not there yet is no fault; anything else about it is said in its own words. */
  const missing = $derived(!!check && !check.translated && (!check.text_problem || /^This game has no script yet/.test(check.text_problem)));

  async function look() {
    try {
      const found = await checkPlay(game);
      check = found;
      hero = saved.heroes[game] ?? found.hero_name ?? '';
    } catch (e) {
      textError = errorText(e);
    }
  }

  /** Takes a new script and translations from a folder. */
  export async function updateText() {
    if (updating) return;
    updating = true;
    try {
      const folder = await pickGameFolder();
      if (!folder) return;
      check = await updateGameText(game, folder);
      hero ||= check.hero_name ?? '';
      textError = '';
    } catch (e) {
      textError = errorText(e);
    } finally {
      updating = false;
      await tick();
      box?.scrollIntoView?.({ block: 'nearest' });
    }
  }

  async function listDevices() {
    devices = await source.list();
    const known = choice ?? saved.choice;
    // Hidden devices: the card used before is probably still there. Play makes sure.
    choice = known && hidden ? known : choose(devices, known);
  }
  /** Finds the card. Seeing the devices turns a camera on for a moment, so only when `sure` or for a card it does not know. */
  async function findCard(sure = false) {
    cardError = '';
    try {
      await listDevices();
      if (choice && !(sure && hidden)) return;
      await source.unlock();
      await listDevices();
    } catch (e) {
      cardError = (e as DOMException | null)?.name === 'NotAllowedError' ? NOT_ALLOWED : errorText(e);
    }
  }

  function pickCard(id: string) {
    const video = devices!.video.find((d) => d.id === id)!;
    choice = { video, audio: soundOf(video, devices!.audio) };
  }

  const fonts = subtitleFonts();
  let ready: Promise<void> = Promise.resolve();
  let gone = false;
  async function start() {
    if (!choice || starting) return;
    starting = true;
    // What was saved about the game may still be on its way.
    await ready;
    if (hidden) await findCard(true);
    await fonts;
    starting = false;
    if (gone || !choice || cardError) return;
    if (named && !asking && loadSettings().heroes[game] === undefined) {
      asking = true;
      await tick();
      heroField?.select();
      return;
    }
    saveSettings({ choice, ...(named && { heroes: { ...loadSettings().heroes, [game]: hero.trim() } }) });
    onplay();
  }

  onMount(() => {
    void findCard();
    ready = look();
    // A card plugged in now shows up by itself.
    const stopWatching = source.onChange(() => void listDevices().catch(() => {}));
    return () => {
      gone = true;
      stopWatching();
    };
  });
</script>

<div class="entry" bind:this={box}>
  <button type="button" class="play" disabled={!choice || starting} onclick={start}
    onmouseenter={() => (pointed = true)} onmouseleave={() => (pointed = false)}
    onfocus={(e) => (pointed ||= e.currentTarget.matches(':focus-visible'))} onblur={() => (pointed = false)}>
    <DitherIcon picture={console} size={CONSOLE} cell={4} edge={false} lit={(pointed && !!choice) || starting} />Play
  </button>

  <div class="facts">
    <p>
      {#if textError}
        <span class="problem" role="alert">{textError}</span>
      {:else if !check}
        Looking for the Vietnamese…
      {:else if missing}
        <b>No Vietnamese yet.</b> You can still play.
        <button type="button" class="bc-link" disabled={updating} onclick={updateText}>Add it</button>
      {:else if check.text_problem}
        <span class="problem">{check.text_problem}</span>
      {:else if check.translated < check.sentences}
        <b>{n(check.translated)} of {n(check.sentences)} sentences in Vietnamese</b>
      {:else}
        <b>Vietnamese ready</b>
      {/if}
    </p>
    {#if check?.damaged}
      <p class="problem">The game's text is damaged, so the previous copy is used. Update the game's text. ({check.damaged})</p>
    {/if}
    {#if check?.refused}
      <p class="problem">{n(check.refused)} translations do not match this game's script and are left out.</p>
    {/if}
    {#if check?.ocr_problem}<p class="problem">{check.ocr_problem}</p>{/if}

    {#if asking}
      <form
        onsubmit={(e) => {
          e.preventDefault();
          void start();
        }}
      >
        <label for="hero">What did you name the hero?</label>
        <input id="hero" type="text" maxlength="40" autocomplete="off" spellcheck="false" bind:this={heroField} bind:value={hero} />
        <span>Then press Play.</span>
      </form>
    {/if}

    <p class="card">
      {#if cardError}
        <span class="problem">{cardError}</span> <button type="button" class="bc-link" onclick={() => findCard(true)}>Retry</button>
      {:else if choice}
        {plainName(choice.video) || 'Your capture card'}, {choice.audio ? 'with sound' : 'without sound'}
      {:else if unsure}
        <span class="problem">Which one is your capture card?</span>
        {#each devices!.video as d, i (d.id)}<button type="button" class="bc-link" onclick={() => pickCard(d.id)}>{plainName(d) || `Camera ${i + 1}`}</button>{/each}
      {:else if devices}
        <span class="problem">No capture card found. Plug it in and it shows up here.</span>
      {:else}
        Looking for the capture card…
      {/if}
    </p>
  </div>
</div>

<style>
  .entry { display: flex; align-items: center; gap: var(--space-8); margin-top: 26px; }
  /* No plate: the gold console is the button, with its word. */
  .play { flex: none; display: inline-flex; align-items: center; gap: 20px; padding: 0; border: 0; background: none; color: var(--ink); font-size: var(--text-head); font-weight: 500; line-height: 1; cursor: var(--pointer-sword, pointer); transition: color var(--dur-hover) var(--ease-out); }
  .play:hover:enabled { color: var(--gold); }
  .play:focus-visible { outline: 2px solid var(--gold); outline-offset: 8px; }
  .play:disabled { opacity: 0.5; cursor: var(--pointer-arrow, default); }
  .facts { max-width: 70ch; color: var(--ink-muted); }
  b { font-weight: 500; color: var(--ink); }
  p { margin: 0; }
  .facts .bc-link { margin-left: 6px; }
  .problem { color: var(--warn); }
  .card .bc-link { margin: 0 0 0 20px; }
  form { display: flex; flex-wrap: wrap; gap: 0 8px; }
  input { field-sizing: content; min-width: 3ch; max-width: 100%; height: 30px; box-sizing: border-box; padding: 0; border: 0; border-bottom: 1px solid var(--line-strong); background: none; color: var(--ink); transition: border-color var(--dur-hover) var(--ease-out); }
  input:hover { border-color: var(--lapis); }
  input:focus-visible { outline: none; border-color: var(--gold); }
</style>
