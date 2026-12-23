<script lang="ts" module>
  import type { Choice as CardChoice } from '../card';

  export interface Start {
    /** Null plays without subtitles. */
    game: string | null;
    /** The name the player gave the hero. */
    hero: string | null;
    choice: CardChoice;
  }
</script>

<script lang="ts">
  /**
   * Before playing: which game, which card, the hero's name, and what is wrong
   * with any of them. Only a missing card stops Start; the rest costs subtitles.
   */
  import { onMount } from 'svelte';
  import { errorText } from '$lib/shared/api';
  import { listGames, pickGameFolder, type GameSummary } from '$lib/modules/library';
  import { checkPlay, updateGameText, type PlayCheck } from '../api';
  import { choose, plainName, soundOf, type CardSource, type Choice, type Devices } from '../card';
  import { subtitleFonts } from '../fonts';
  import { NOT_ALLOWED } from '../messages';
  import { loadSettings, saveSettings } from '../settings';

  let { source, onstart }: { source: CardSource; onstart: (start: Start) => void } = $props();

  const saved = loadSettings();
  let games = $state.raw<GameSummary[] | null>(null);
  let game = $state<string | null>(null);
  let check = $state.raw<PlayCheck | null>(null);
  let textError = $state('');
  let updating = $state(false);
  let hero = $state('');
  let devices = $state.raw<Devices | null>(null);
  let choice = $state.raw<Choice | null>(null);
  let cardError = $state('');
  let starting = $state(false);

  const n = (v: number) => v.toLocaleString('en');
  const title = $derived(games?.find((g) => g.id === game)?.title ?? '');

  /** Counts checks; only the answer to the latest one is used. */
  let checks = 0;
  async function openGame(id: string) {
    game = id;
    hero = '';
    check = null;
    textError = '';
    const mine = ++checks;
    try {
      const found = await checkPlay(id);
      if (mine !== checks) return;
      check = found;
      hero = loadSettings().heroes[id] ?? found.hero_name ?? '';
    } catch (e) {
      if (mine === checks) textError = errorText(e);
    }
  }

  async function updateText() {
    const id = game!;
    updating = true;
    try {
      const folder = await pickGameFolder();
      if (!folder) return;
      const found = await updateGameText(id, folder);
      if (id !== game) return;
      check = found;
      textError = '';
    } catch (e) {
      if (id === game) textError = errorText(e);
    } finally {
      updating = false;
    }
  }

  async function findCard() {
    cardError = '';
    try {
      await source.unlock();
      await listDevices();
    } catch (e) {
      cardError = (e as DOMException | null)?.name === 'NotAllowedError' ? NOT_ALLOWED : errorText(e);
    }
  }
  async function listDevices() {
    devices = await source.list();
    choice = choose(devices, choice ?? saved.choice);
  }

  function pickCard(id: string) {
    const video = devices!.video.find((d) => d.id === id)!;
    choice = { video, audio: soundOf(video, devices!.audio) };
  }
  function pickSound(id: string) {
    const audio = devices!.audio.find((d) => d.id === id) ?? null;
    choice = { video: choice!.video, audio, ...(!audio && { silent: true }) };
  }

  const fonts = subtitleFonts();
  /** Done when the picked game was looked at. */
  let ready: Promise<void> = Promise.resolve();
  let gone = false;
  async function start() {
    if (!choice) return;
    starting = true;
    // The game and the hero's saved name may still be on their way.
    await ready;
    await fonts;
    starting = false;
    if (gone || !choice) return;
    const name = hero.trim();
    saveSettings({ choice, game, ...(game && check?.hero_name && { heroes: { ...loadSettings().heroes, [game]: name } }) });
    onstart({ game, hero: name || null, choice });
  }

  onMount(() => {
    void findCard();
    ready = listGames().then(
      (list) => {
        games = list.games;
        const first = games.find((g) => g.id === saved.game) ?? games[0];
        if (first) return openGame(first.id);
      },
      (e) => {
        games = [];
        textError = errorText(e);
      },
    );
    // A card plugged in now shows up by itself.
    const stopWatching = source.onChange(() => void listDevices().catch(() => {}));
    return () => {
      gone = true;
      stopWatching();
    };
  });
</script>

<section>
  <p class="bc-label">Play</p>
  <h1>{title || 'Play'}</h1>

  <dl>
    {#if games && games.length > 1}
      <dt><label for="game">Game</label></dt>
      <dd>
        <select id="game" class="bc-field__control" value={game} onchange={(e) => (ready = openGame(e.currentTarget.value))}>
          {#each games as g (g.id)}<option value={g.id}>{g.title}</option>{/each}
        </select>
      </dd>
    {/if}

    <dt><label for="card">Card</label></dt>
    <dd>
      {#if cardError}
        <p class="problem">{cardError}</p>
        <button type="button" class="bc-btn bc-btn--outline" onclick={findCard}>Retry</button>
      {:else if devices && !devices.video.length}
        <p class="problem">No capture card found. Plug it in and it shows up here.</p>
      {:else if devices}
        <select id="card" class="bc-field__control" value={choice?.video.id ?? ''} onchange={(e) => pickCard(e.currentTarget.value)}>
          {#if !choice}<option value="" disabled>Choose a device</option>{/if}
          {#each devices.video as d, i (d.id)}<option value={d.id}>{plainName(d) || `Camera ${i + 1}`}</option>{/each}
        </select>
        {#if !choice}<p class="problem">Pick your capture card. A webcam is listed here too.</p>{/if}
      {:else}
        <p class="quiet">Looking for it…</p>
      {/if}
    </dd>

    {#if devices && choice}
      <dt><label for="sound">Sound</label></dt>
      <dd>
        <select id="sound" class="bc-field__control" value={choice.audio?.id ?? ''} onchange={(e) => pickSound(e.currentTarget.value)}>
          <option value="">No sound</option>
          {#each devices.audio as d, i (d.id)}<option value={d.id}>{plainName(d) || `Sound input ${i + 1}`}</option>{/each}
        </select>
      </dd>
    {/if}

    {#if check?.hero_name}
      <dt><label for="hero">Hero's name</label></dt>
      <dd>
        <input id="hero" class="bc-field__control" type="text" maxlength="40" autocomplete="off" spellcheck="false" bind:value={hero} />
        <p class="quiet">As you named them in the game.</p>
      </dd>
    {/if}

    <dt>Text</dt>
    <dd>
      {#if games && !games.length}
        <p class="quiet">No games yet, so there are no subtitles. <a href="/">Add one in the Library</a>.</p>
      {/if}
      {#if check?.text_problem}
        <p class="problem">{check.text_problem}</p>
      {:else if check}
        <p>{n(check.translated)} of {n(check.sentences)} sentences translated</p>
      {/if}
      {#if check?.damaged}
        <p class="problem">The game's text is damaged, so the previous copy is used. Update the game's text. ({check.damaged})</p>
      {/if}
      {#if check?.refused}
        <p class="problem">{n(check.refused)} translations do not match this game's script and are left out.</p>
      {/if}
      {#if check?.ocr_problem}<p class="problem">{check.ocr_problem}</p>{/if}
      {#if textError}<p class="problem" role="alert">{textError}</p>{/if}
      {#if game}
        <button type="button" class="bc-btn bc-btn--ghost update" disabled={updating} onclick={updateText}>Update the game's text</button>
      {/if}
    </dd>
  </dl>

  <button type="button" class="bc-btn bc-btn--primary" disabled={!choice || starting} onclick={start}>Start</button>
</section>

<style>
  section { max-width: 760px; padding: var(--space-6) 0 var(--space-12); font-family: var(--font-ui); }
  h1 { margin: var(--space-2) 0 var(--space-6); font-family: var(--font-display); font-weight: 400; font-size: 40px; line-height: 1; letter-spacing: -0.015em; }
  dl { display: grid; grid-template-columns: 128px 1fr; margin: 0 0 var(--space-4); }
  dt, dd { margin: 0; padding: var(--space-4) 0; border-top: 1px solid var(--line); }
  dt { padding-top: 28px; line-height: 20px; color: var(--ink-muted); }
  dt:last-of-type { padding-top: var(--space-4); line-height: 24px; }
  dd { display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-2); min-width: 0; }
  dd p { margin: 0; font-size: 15px; line-height: 24px; }
  select, input { width: 100%; max-width: 440px; box-sizing: border-box; }
  .quiet { color: var(--ink-muted); }
  .problem { color: var(--warn); }
  a { color: var(--lapis); }
  .update { padding: 0; }
</style>
