<script lang="ts">
  /**
   * The game on screen: the card's picture and sound, the subtitles over it, one
   * message when something is wrong, controls that hide, and beside it the settings or
   * what the app reads.
   * It keeps the card open (card.ts), watches the picture (watch.ts) and sends it to the reader
   * (readLoop.ts). A null `session` plays without subtitles. Dragging over the picture
   * translates an area (Lens.svelte).
   */
  import { onMount } from 'svelte';
  import { readPicture, type Reading, type View } from '../api';
  import { FULL, openCard, same, type Card, type CardSource, type CardState, type Choice } from '../card';
  import { keep, type Line } from '../heard';
  import { messageFor } from '../messages';
  import { pictureCopier } from '../picture';
  import { startReading, type Timing } from '../readLoop';
  import { loadSettings, saveSettings } from '../settings';
  import { door, gear, screen, speech } from '$lib/shared/ui/buttons';
  import DitherButton from '$lib/shared/ui/DitherButton.svelte';
  import { pictureWatch, type Watched } from '../watch';
  import HeardList from './HeardList.svelte';
  import Lens from './Lens.svelte';
  import Settings from './Settings.svelte';
  import Subtitles from './Subtitles.svelte';

  let { source, choice, session, game = null, notice = null, hero = null, onleave, onpick, onhero, onreading, onerror }: {
    source: CardSource;
    choice: Choice;
    session: number | null;
    /** Whose words the translated areas use; null for the fake game. */
    game?: string | null;
    /** Why there are no subtitles; shown for a while. */
    notice?: string | null;
    /** The hero's name, to change it; null when there is none. */
    hero?: string | null;
    onleave: () => void;
    /** Another card or sound was picked. */
    onpick?: (choice: Choice) => void;
    onhero?: (name: string) => void;
    onreading?: (reading: Reading, timing: Timing) => void;
    onerror?: (message: string) => void;
  } = $props();

  const NOTHING: View = { subtitles: [], marks: [], wrong_script: false };
  const CHECK_EVERY_MS = 250;
  /** Failed reads in a row before the user is told. */
  const ERRORS_TO_TELL = 4;
  const REST_AFTER_MS = 3000;
  const NOTICE_MS = 12_000;
  /** A picture that lasted this long may be opened again by itself. */
  const LASTED_MS = 10_000;

  const saved = loadSettings();
  let stage: HTMLDivElement;
  let video = $state<HTMLVideoElement>()!;
  let card: Card | undefined;

  let shown = $state.raw<CardState>({ stream: null, problem: null, size: null });
  let watched = $state<Watched>('ok');
  let view = $state.raw<View>(NOTHING);
  let lines = $state.raw<Line[]>([]);
  let reader = $state<string | null>(null);
  let volume = $state(saved.volume);
  let muted = $state(saved.muted);
  let resting = $state(false);
  let full = $state(false);
  /** An area is being translated: the picture is held and only that is shown. */
  let looking = $state(false);
  /** The panel that stands beside the game. */
  let side = $state<'heard' | 'settings' | null>(null);
  /** The card and sound in use; the settings change them. */
  let using = $derived(choice);
  /** Which of the buttons on the right shows its word. */
  let pointed = $state({ heard: false, settings: false, full: false });
  const screenPicture = $derived(screen(full));
  /** Passing messages that had their time. */
  let seen = $state({ notice: false, size: false });

  let width = $state(0);
  let height = $state(0);
  /** The size the picture really has; the card may only have promised another. */
  let real = $state.raw<CardState['size']>(null);
  const picture = $derived(real ?? FULL);
  /** Where the picture is inside the stage; the rest is black. */
  const box = $derived.by(() => {
    const scale = Math.min(width / picture.width, height / picture.height);
    const size = { width: picture.width * scale, height: picture.height * scale };
    return { left: (width - size.width) / 2, top: (height - size.height) / 2, ...size };
  });

  // A line on a black scene is a picture, not a missing one.
  const talking = $derived(view.subtitles.length + view.marks.length > 0);
  const message = $derived(
    messageFor({
      card: shown.problem,
      picture: watched === 'no_picture' && talking ? 'ok' : watched,
      reader: reader ?? (seen.notice ? null : notice),
      size: seen.size ? null : (real ?? shown.size),
    }),
  );
  const passing = $derived(!message ? null : message.text === notice ? 'notice' : message.text.startsWith('The card sends') ? 'size' : null);
  $effect(() => {
    const which = passing;
    if (!which) return;
    const timer = setTimeout(() => (seen[which] = true), NOTICE_MS);
    return () => clearTimeout(timer);
  });

  // Another session numbers its bubbles from 1 again.
  $effect(() => {
    void session;
    lines = [];
  });

  const visible = () => document.visibilityState === 'visible';

  let watch = pictureWatch();
  /** A frame came since the card was opened or the window was shown. */
  let fresh = false;
  /** Counts the times everything was forgotten; an answer for a picture from before is old. */
  let scene = 0;
  let sceneRead = 0;
  let errors = 0;
  /** When a frozen picture was last opened again. */
  let reopenedAt = -Infinity;

  function forget() {
    scene++;
    fresh = false;
    view = NOTHING;
  }

  function cardChanged(state: CardState) {
    if (state.stream !== shown.stream) {
      video.srcObject = state.stream;
      if (state.stream) void video.play().catch(() => {});
      watch = pictureWatch();
      watched = 'ok';
      real = null;
      forget();
    }
    shown = state;
  }

  function check() {
    if (!shown.stream) return;
    const now = performance.now();
    const answer = watch.check(now, visible());
    if (answer === 'slept') card?.reopen();
    else if (answer === 'frozen' && now - reopenedAt > LASTED_MS) {
      reopenedAt = now;
      card?.reopen();
    } else {
      // While it stays frozen it is not opened again by itself.
      if (answer === 'frozen') reopenedAt = now;
      watched = answer;
    }
  }

  /** What the message is about comes first, also when the sound failed too. */
  function retry() {
    if (watched === 'frozen') card?.reopen();
    else card?.retry();
  }

  function grab() {
    if (!shown.stream || !fresh || !visible()) return null;
    const grey = copy(video);
    if (grey) watch.look(grey, performance.now());
    sceneRead = scene;
    return session === null ? null : grey;
  }

  function read(reading: Reading, timing: Timing) {
    onreading?.(reading, timing);
    errors = 0;
    reader = reading.problem;
    if (!fresh || sceneRead !== scene) return;
    view = reading.view;
    lines = keep(lines, reading.heard);
  }

  function readFailed(sentence: string) {
    onerror?.(sentence);
    if (++errors < ERRORS_TO_TELL) return;
    reader = `Subtitles stopped: ${sentence}`;
    view = NOTHING;
  }

  let copy: ReturnType<typeof pictureCopier>;
  let resting_at: ReturnType<typeof setTimeout> | undefined;

  function moved() {
    resting = false;
    clearTimeout(resting_at);
    resting_at = setTimeout(rest, REST_AFTER_MS);
  }
  function rest() {
    // Someone who uses a panel, or moves with the keyboard, still needs the controls.
    if (side || stage.querySelector(':focus-visible')) moved();
    else resting = true;
  }

  function toggle(panel: 'heard' | 'settings') {
    side = side === panel ? null : panel;
  }
  function toggleFull() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void stage.requestFullscreen().catch(() => {});
  }
  function setSound(change: { volume?: number; muted?: boolean }) {
    ({ volume, muted } = { volume, muted, ...change });
    saveSettings({ volume, muted });
  }
  function pick(next: Choice) {
    const samePicture = !!card && !!same([next.video], using.video);
    using = next;
    onpick?.(next);
    if (samePicture) return card!.listen(next.audio);
    card?.close();
    cardChanged({ stream: null, problem: null, size: null });
    card = openCard(source, next, cardChanged);
  }
  function keyPressed(e: KeyboardEvent) {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
    if (e.key === 'Escape') side = null;
    const field = e.target instanceof Element && e.target.closest('input:not([type=range], [type=radio]), select, textarea');
    if (field) return;
    const key = e.key.toLowerCase();
    if (key === 'f') toggleFull();
    if (key === 'm') setSound({ muted: !muted });
  }
  function leave() {
    if (document.fullscreenElement) void document.exitFullscreen();
    onleave();
  }

  $effect(() => {
    video.volume = volume;
    video.muted = muted;
  });

  onMount(() => {
    copy = pictureCopier();
    let frame = 0;
    const nextFrame = () => {
      frame = video.requestVideoFrameCallback(() => {
        fresh = visible();
        watch.frame(performance.now());
        nextFrame();
      });
    };
    nextFrame();
    card = openCard(source, using, cardChanged);
    const stopReading = startReading({ grab, read: (grey) => readPicture(session!, grey), onReading: read, onError: readFailed });
    const checking = setInterval(check, CHECK_EVERY_MS);

    // A controller does not count as using the PC, so ask Windows to stay awake.
    let gone = false;
    let lock: WakeLockSentinel | undefined;
    const release = (l?: WakeLockSentinel) => void l?.release().catch(() => {});
    const stayAwake = () =>
      navigator.wakeLock?.request('screen').then(
        (l) => (gone ? release(l) : void (lock = l)),
        () => {},
      );
    void stayAwake();

    const visibilityChanged = () => {
      check();
      forget();
      if (visible()) void stayAwake();
    };
    const fullChanged = () => (full = document.fullscreenElement === stage);
    document.addEventListener('visibilitychange', visibilityChanged);
    document.addEventListener('fullscreenchange', fullChanged);
    moved();

    return () => {
      gone = true;
      stopReading();
      card?.close();
      clearInterval(checking);
      clearTimeout(resting_at);
      video.cancelVideoFrameCallback(frame);
      video.srcObject = null;
      release(lock);
      document.removeEventListener('visibilitychange', visibilityChanged);
      document.removeEventListener('fullscreenchange', fullChanged);
    };
  });
</script>

<svelte:window onkeydown={keyPressed} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="stage" class:resting class:looking class:aside={side} bind:this={stage} onmousemove={moved} onfocusin={moved}>
  <div class="game" bind:clientWidth={width} bind:clientHeight={height}>
    <!-- svelte-ignore a11y_media_has_caption, a11y_click_events_have_key_events -->
    <video
      bind:this={video}
      playsinline
      onclick={() => (side = null)}
      ondblclick={toggleFull}
      onresize={() => video.videoWidth && (real = { width: video.videoWidth, height: video.videoHeight })}
    ></video>
    {#if video}
      <!-- They go on underneath, so a line that is still said is there again afterwards. -->
      <div class="subtitles"><Subtitles {view} {video} {box} /></div>
      <Lens {game} {video} {box} bind:open={looking} />
    {/if}

    <div class="top">
      <div class="controls">
        <DitherButton picture={door} label="Leave" word onclick={leave} />
        <span class="words right" aria-hidden="true">
          <span class:on={pointed.heard}>What the app reads</span>
          <span class:on={pointed.settings}>Settings</span>
          <span class:on={pointed.full}>{full ? 'Leave full screen' : 'Full screen'}</span>
        </span>
        <DitherButton picture={speech} label="What the app reads" held={side === 'heard'} expanded={side === 'heard'} onclick={() => toggle('heard')} bind:pointed={pointed.heard} />
        <DitherButton picture={gear} label="Settings" held={side === 'settings'} expanded={side === 'settings'} onclick={() => toggle('settings')} bind:pointed={pointed.settings} />
        <DitherButton picture={screenPicture} label={full ? 'Leave full screen' : 'Full screen'} keys="F" onclick={toggleFull} bind:pointed={pointed.full} />
      </div>
      {#if message}
        <div class="message" role="status">
          <p>{message.text}</p>
          {#if message.retry}<button type="button" class="bc-btn bc-btn--outline" onclick={retry}>Retry</button>{/if}
        </div>
      {:else if !shown.stream}
        <p class="opening">Opening the capture card…</p>
      {/if}
    </div>
  </div>
  <Settings
    open={side === 'settings'} covered={side === 'heard'} {source} choice={using} {volume} {muted} {hero} {onhero}
    onpick={pick} onvolume={(volume) => setSound({ volume, muted: false })}
  />
  <HeardList open={side === 'heard'} covered={side === 'settings'} {lines} />
</div>

<style>
  .stage { --side: min(440px, 50%); position: relative; width: 100%; height: var(--stage-height, calc(100vh - var(--titlebar-h))); overflow: hidden; background: var(--night-000); }
  .stage:fullscreen { height: 100vh; }
  .resting, .resting video { cursor: none; }
  /* The game steps aside for a panel, so it covers neither it nor the subtitles. */
  .game { position: absolute; inset: 0; user-select: none; transition: right 420ms var(--ease-out); }
  .aside .game { right: var(--side); }
  video { display: block; width: 100%; height: 100%; object-fit: contain; cursor: var(--pointer-quill, crosshair); }
  .looking video { cursor: var(--pointer-quill, crosshair); }
  .looking .subtitles, .looking .top { visibility: hidden; }
  .top { position: absolute; inset: 0 0 auto; padding: 14px 18px; display: flex; flex-direction: column; align-items: center; gap: var(--space-3); pointer-events: none; }
  .controls { display: flex; align-items: center; gap: 10px; width: 100%; transition: opacity var(--dur-hover) var(--ease-out); }
  /* Between the buttons a drag over the game can start. */
  .controls :global(.button) { pointer-events: auto; }
  .resting .controls { opacity: 0; }
  .resting .controls :global(.button) { pointer-events: none; }
  .words { display: grid; flex: 1; align-items: center; font-family: var(--font-display); font-size: 22px; font-weight: 500; color: var(--ink); text-shadow: 0 0 2px var(--night-000), 0 0 2px var(--night-000), 0 0 3px var(--night-000), 0 0 6px var(--night-000), 0 0 14px var(--night-000); pointer-events: none; }
  .words span { grid-area: 1 / 1; white-space: nowrap; opacity: 0; transition: opacity 200ms, translate 300ms var(--ease-out); }
  .right span { justify-self: end; translate: 8px 0; }
  .words .on { opacity: 1; translate: none; }
  .message { display: flex; align-items: center; gap: var(--space-4); max-width: 760px; padding: var(--space-3) var(--space-4); border-radius: var(--radius-sm); background: var(--night-200); color: var(--ink); pointer-events: auto; }
  .message p, .opening { margin: 0; }
  .opening { color: var(--ink-muted); }
  @media (prefers-reduced-motion: reduce) { .game, .controls, .words span { transition: none; } }
</style>
