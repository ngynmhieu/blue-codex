<script lang="ts">
  /**
   * A newer version on the Library: a comet with the number, over the night on the same
   * cells (widgets/comet.ts), with real buttons over the drawing. Its comet or Update
   * downloads it (progress.svelte.ts); once it is there the comet says so, flies off, and
   * the app closes and opens again. Leaving the Library stops that last part, so nothing
   * is installed while another page shows. Later leaves a small star that brings it back.
   */
  import { onMount, tick } from 'svelte';
  import { DitherCanvas, nightStage, reducedMotion } from '$lib/shared/dither';
  import { work } from '$lib/shared/work.svelte';
  import { forget, install, running, start } from '../progress.svelte';
  import { isPostponed, newerVersion, postpone } from '../offer';
  import { cometScene, rest, type Look } from '../widgets/comet';

  let { leaving = false }: {
    /** The player is on the way to another page, while this one still shows. */
    leaving?: boolean;
  } = $props();

  /** How long it says "Opening again", and how long it flies. */
  const SAY_MS = 1300;
  const FLY_MS = 1700;

  let version = $state<string | null>(null);
  let putOff = $state(false);
  let pointed = $state(false);
  /** The end of an update: saying so, flying off, and gone. */
  let end = $state<'saying' | 'flying' | 'gone'>('saying');
  let flownAt = $state(0);

  let layer: HTMLDivElement;
  let size = $state.raw({ width: 0, height: 0 });
  let scaling = $state(1);
  const stage = $derived(nightStage(size.width, size.height, scaling || 1));

  let comet = $state<HTMLButtonElement>();
  let star = $state<HTMLButtonElement>();
  let bar = $state<HTMLParagraphElement>();

  const working = $derived(running.step === 'loading' || running.step === 'ready');
  const failed = $derived(running.step === 'failed');
  const shown = $derived(!!version && !(running.step === 'ready' && end === 'gone'));
  const later = $derived(putOff && !working);

  const now = rest();
  const look = $derived.by((): Look => {
    const percent = working ? running.percent : null;
    const flying = running.step === 'ready' && end === 'flying';
    return {
      state: later ? 'later' : flying ? 'flying' : working ? 'working' : 'offered',
      text: percent === null ? (version ?? '') : `${percent}%`,
      gold: running.step === 'ready' ? 1 : (percent ?? 0) / 100,
      pointed,
      since: flownAt,
    };
  });
  const scene = $derived(cometScene(stage, look, now));

  // Where the head's middle is, and where the picture begins, in CSS pixels.
  const head = $derived({ x: stage.head.x * stage.cell, y: stage.head.y * stage.cell });
  const picture = $derived(stage.left * stage.cell);

  // Downloaded: say so, fly off, install. Leaving the page stops the timers, from
  // the click on, and so does work that closing would cut off; they start again after it.
  $effect(() => {
    if (running.step !== 'ready' || leaving || work.running > 0) {
      end = 'saying';
      return;
    }
    let timer = setTimeout(() => {
      const leave = () => {
        end = 'gone';
        void install();
      };
      if (reducedMotion()) return leave();
      flownAt = performance.now() / 1000;
      end = 'flying';
      timer = setTimeout(leave, FLY_MS);
    }, SAY_MS);
    return () => clearTimeout(timer);
  });

  // A failure brings the comet back: a keyboard that was on the progress goes to it, also
  // when the progress had flown off before the failure came.
  let hadFocus = false;
  $effect.pre(() => {
    void [running.step, end];
    if (bar && document.activeElement === bar) hadFocus = true;
  });
  $effect(() => {
    if (!failed) return;
    if (hadFocus && (!document.activeElement || document.activeElement === document.body)) comet?.focus();
    hadFocus = false;
  });

  onMount(() => {
    let gone = false;
    const found = (v: string) => {
      version = v;
      putOff = isPostponed(v);
    };
    // An update that runs or failed is known already.
    if (running.step !== 'none' && running.version) found(running.version);
    else void newerVersion().then((newer) => !gone && newer && found(newer.version));

    const measure = () => {
      const { width, height } = layer.getBoundingClientRect();
      if (width !== size.width || height !== size.height) size = { width, height };
    };
    measure();
    const resized = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    resized?.observe(layer);
    return () => {
      gone = true;
      resized?.disconnect();
    };
  });

  async function update() {
    pointed = false;
    start(version!);
    await tick();
    bar?.focus();
  }

  async function putAway() {
    postpone(version);
    if (failed) forget();
    pointed = false;
    putOff = true;
    await tick();
    star?.focus();
  }

  async function bringBack() {
    postpone(null);
    putOff = false;
    await tick();
    comet?.focus();
  }

  const point = {
    onmouseenter: () => (pointed = true),
    onmouseleave: () => (pointed = false),
    onfocus: () => (pointed = true),
    onblur: () => (pointed = false),
  };
</script>

<svelte:window bind:devicePixelRatio={scaling} />

<div class="layer" bind:this={layer}>
  {#if shown}
    <DitherCanvas {scene} cellPx={stage.cellPx} fit="cover" ground="night" animated />
    {#if later}
      <button type="button" class="star" style:left="{head.x}px" style:top="{head.y}px" aria-label="Show version {version} again" bind:this={star} onclick={bringBack}></button>
    {:else if !working}
      <button
        type="button"
        class="comet"
        style:left="{head.x - 82 * stage.cell}px"
        style:top="{head.y - 26 * stage.cell}px"
        style:width="{96 * stage.cell}px"
        style:height="{38 * stage.cell}px"
        aria-label="Update to version {version}"
        bind:this={comet}
        onclick={update}
        {...point}
      ></button>
    {/if}
    <!-- Always there, so that what appears in it is read out. -->
    <div
      class="words"
      aria-live="polite"
      data-quiet={later || end === 'flying' ? undefined : true}
      style:left="{head.x}px"
      style:top="{head.y + 15 * stage.cell}px"
      style:--limit="{picture - 20 - head.x}px"
    >
      {#if working}
        {#if end !== 'flying'}
          <p
            class="said"
            role="progressbar"
            tabindex="-1"
            aria-label="Updating to version {version}"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-valuenow={running.percent ?? undefined}
            bind:this={bar}
          >
            {running.step === 'ready' ? 'Opening again' : 'Downloading'}
          </p>
        {/if}
      {:else if !later}
        {#if failed}<p class="problem" title={running.problem}>It did not work</p>{/if}
        <div class="choices">
          <button type="button" class="update" onclick={update} {...point}>{failed ? 'Try again' : 'Update'}</button>
          <button type="button" class="later" onclick={putAway}>Later</button>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  /* Over the night. It lets the pointer through, but for its buttons. */
  .layer { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
  button { pointer-events: auto; padding: 0; border: 0; background: none; cursor: var(--pointer-hand, pointer); }
  button:focus-visible { outline: 2px solid var(--gold); outline-offset: 3px; }
  .comet { position: absolute; cursor: var(--pointer-sword, pointer); }
  .star { position: absolute; width: 44px; height: 44px; margin: -22px 0 0 -22px; }
  /* Centred on the head, but ending before the picture. */
  .words {
    position: absolute;
    display: flex;
    flex-direction: column;
    align-items: center;
    width: max-content;
    transform: translateX(min(-50%, calc(var(--limit) - 100%)));
  }
  p { margin: 0; white-space: nowrap; }
  .said { color: var(--ink-muted); outline: none; }
  .said:focus-visible { outline: 2px solid var(--gold); outline-offset: 3px; }
  /* Pointed at for its reason. */
  .problem { color: var(--warn); pointer-events: auto; }
  .choices { display: flex; gap: var(--space-6); pointer-events: auto; }
  .update { color: var(--gold); font-weight: 600; cursor: var(--pointer-sword, pointer); }
  .update:hover { color: var(--gold-bright); }
  .later { color: var(--ink-muted); }
  .later:hover { color: var(--ink); }
</style>
