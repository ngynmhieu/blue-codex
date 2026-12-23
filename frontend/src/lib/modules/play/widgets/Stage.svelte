<script lang="ts">
  /**
   * The game on screen: the card's picture and sound, the subtitles over it, one
   * message when something is wrong, and controls that hide. It keeps the card
   * open (card.ts), watches the picture (watch.ts) and sends it to the reader
   * (readLoop.ts). A null `session` plays without subtitles.
   */
  import { onMount } from 'svelte';
  import { readPicture, type Reading, type View } from '../api';
  import { FULL, openCard, type Card, type CardSource, type CardState, type Choice } from '../card';
  import { messageFor } from '../messages';
  import { pictureCopier } from '../picture';
  import { startReading, type Timing } from '../readLoop';
  import { loadSettings, saveSettings } from '../settings';
  import { pictureWatch, type Watched } from '../watch';
  import Subtitles from './Subtitles.svelte';

  let { source, choice, session, notice = null, onleave, onreading, onerror }: {
    source: CardSource;
    choice: Choice;
    session: number | null;
    /** Why there are no subtitles; shown for a while. */
    notice?: string | null;
    onleave: () => void;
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
  let reader = $state<string | null>(null);
  let volume = $state(saved.volume);
  let muted = $state(saved.muted);
  let resting = $state(false);
  let full = $state(false);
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
      wrongScript: view.wrong_script,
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
    if (fresh && sceneRead === scene) view = reading.view;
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
    // Someone who moves with the keyboard still needs to see where they are.
    if (stage.querySelector(':focus-visible')) moved();
    else resting = true;
  }

  function toggleFull() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void stage.requestFullscreen().catch(() => {});
  }
  function setSound(change: { volume?: number; muted?: boolean }) {
    ({ volume, muted } = { volume, muted, ...change });
    saveSettings({ volume, muted });
  }
  function keyPressed(e: KeyboardEvent) {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
    const field = e.target instanceof Element && e.target.closest('input:not([type=range]), select, textarea');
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
    card = openCard(source, choice, cardChanged);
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
<div class="stage" class:resting bind:this={stage} bind:clientWidth={width} bind:clientHeight={height} onmousemove={moved} onfocusin={moved}>
  <!-- svelte-ignore a11y_media_has_caption -->
  <video
    bind:this={video}
    playsinline
    ondblclick={toggleFull}
    onresize={() => video.videoWidth && (real = { width: video.videoWidth, height: video.videoHeight })}
  ></video>
  {#if video}<Subtitles {view} {video} {box} />{/if}

  <div class="top">
    <div class="controls">
      <button type="button" class="bc-btn control" onclick={leave}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3L5 8l5 5" /></svg>Leave
      </button>
      <span class="space"></span>
      <button type="button" class="bc-btn control" aria-pressed={muted} onclick={() => setSound({ muted: !muted })} title="Mute (M)">
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2 6v4h3l3 3V3L5 6z" />
          {#if muted}<path d="M11 6l4 4M15 6l-4 4" />{:else}<path d="M11 5.5a3.5 3.5 0 010 5M13 3.5a6.4 6.4 0 010 9" />{/if}
        </svg>Mute
      </button>
      <input
        type="range" min="0" max="1" step="0.05" aria-label="Volume" value={muted ? 0 : volume}
        oninput={(e) => setSound({ volume: Number(e.currentTarget.value), muted: false })}
      />
      <button type="button" class="bc-btn control" onclick={toggleFull} title="Full screen (F)">
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d={full ? 'M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4' : 'M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4'} />
        </svg>{full ? 'Leave full screen' : 'Full screen'}
      </button>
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

<style>
  .stage { position: relative; width: 100%; height: var(--stage-height, calc(100vh - var(--titlebar-h))); overflow: hidden; background: var(--night-000); }
  .stage:fullscreen { height: 100vh; }
  .resting { cursor: none; }
  video { display: block; width: 100%; height: 100%; object-fit: contain; }
  .top { position: absolute; inset: 0 0 auto; padding: var(--space-3) var(--space-4); display: flex; flex-direction: column; align-items: center; gap: var(--space-3); pointer-events: none; }
  .controls { display: flex; align-items: center; gap: var(--space-2); width: 100%; pointer-events: auto; transition: opacity var(--dur-hover) var(--ease-out); }
  .resting .controls { opacity: 0; pointer-events: none; }
  .space { flex: 1; }
  .control { gap: 8px; background: var(--night-100); color: var(--ink); }
  .control:hover { background: var(--night-300); }
  svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.5; }
  input[type='range'] { width: 120px; accent-color: var(--lapis); }
  input[type='range']:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; }
  .message { display: flex; align-items: center; gap: var(--space-4); max-width: 760px; padding: var(--space-3) var(--space-4); border-radius: var(--radius-sm); background: var(--night-200); color: var(--ink); pointer-events: auto; }
  .message p, .opening { margin: 0; font-size: 15px; line-height: 1.5; }
  .opening { color: var(--ink-muted); }
  @media (prefers-reduced-motion: reduce) { .controls { transition: none; } }
</style>
