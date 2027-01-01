<script lang="ts">
  /**
   * The setup window (ADR-0035): the name, one word to press, and the codex that opens
   * while Blue Codex is installed. It is the only screen of the setup program; the app
   * itself never comes here.
   */
  import { onMount } from 'svelte';
  import { getCurrentWindow } from '@tauri-apps/api/window';
  import { errorText } from '$lib/shared/api';
  import { DitherCanvas } from '$lib/shared/dither';
  import { install, openApp } from '../api';
  import { LETTER_FONT, LINES, LINE_FONT, NO_PRINT, openingCodex, printCodex } from '../widgets/openingCodex';

  /** The cover takes this long to turn, so that it is seen: installing takes a second or two. */
  const TURN_MS = 3000;
  /** The book does not open fully before the installer is done. */
  const NEARLY = 0.88;
  const CELL = 2;

  let step = $state<'ready' | 'working' | 'done'>('ready');
  let problem = $state<string | null>(null);
  let height = $state(480);
  let open = 0;
  let scene = $state.raw(openingCodex(NO_PRINT, () => open));

  onMount(() => {
    const words = LINES.map((l) => l.text).join('');
    void Promise.all([document.fonts?.load(LINE_FONT, words), document.fonts?.load(LETTER_FONT, 'B')]).then(() => {
      scene = openingCodex(printCodex(height, CELL / (window.devicePixelRatio || 1)), () => open);
    });
  });

  /** Turns the cover towards `to` at its own pace; resolves when it is there. */
  function turn(to: number, ms: number): Promise<void> {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      open = to;
      return Promise.resolve();
    }
    const from = open;
    const start = performance.now();
    return new Promise((there) => {
      const frame = (now: number) => {
        const part = Math.min(1, (now - start) / ms);
        open = from + (to - from) * part;
        if (part < 1) requestAnimationFrame(frame);
        else there();
      };
      requestAnimationFrame(frame);
    });
  }

  async function start() {
    step = 'working';
    problem = null;
    const turning = turn(NEARLY, TURN_MS);
    try {
      await install();
      await turning;
      await turn(1, 500);
      step = 'done';
    } catch (e) {
      problem = errorText(e);
      await turning;
      await turn(0, 900);
      step = 'ready';
    }
  }

  async function begin() {
    problem = null;
    try {
      await openApp();
    } catch (e) {
      problem = errorText(e);
    }
  }

  const close = () => getCurrentWindow().close();
</script>

<main bind:clientHeight={height}>
  <DitherCanvas {scene} cellPx={CELL} ground="night" lantern animated />
  <div class="drag" data-tauri-drag-region></div>
  <h1>Blue Codex</h1>
  <div class="act">
    {#if step === 'working'}
      <span role="status">Installing</span>
    {:else if step === 'done'}
      <button type="button" onclick={begin}>Open</button>
    {:else}
      <button type="button" onclick={start}>{problem ? 'Try again' : 'Install'}</button>
    {/if}
  </div>
  {#if problem}<p role="alert">{problem}</p>{/if}
  {#if step !== 'working'}
    <button type="button" class="close" aria-label="Close" onclick={close}>
      <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M0 0L10 10M10 0L0 10" /></svg>
    </button>
  {/if}
</main>

<style>
  main { position: relative; height: 100%; overflow: hidden; background: var(--night-100); font-family: var(--font); user-select: none; }
  .drag { position: absolute; inset: 0; }
  h1, .act, p { position: absolute; margin: 0; line-height: 1; }
  h1 { left: 44px; top: 52px; font-size: var(--text-title); font-weight: 500; color: var(--ink); pointer-events: none; }
  .act { right: 48px; top: 78px; font-size: var(--text-head); color: var(--ink-muted); }
  .act button { padding: 0; border: 0; background: none; font: inherit; font-weight: 500; color: var(--gold); cursor: var(--pointer-hand, pointer); transition: color var(--dur-hover) var(--ease-out); }
  .act button:hover { color: var(--gold-bright); }
  button:focus-visible { outline: 2px solid var(--gold); outline-offset: 6px; }
  p { left: 48px; right: 48px; top: 136px; font-size: var(--text); line-height: 1.2; color: var(--warn); }
  .close { position: absolute; right: 0; top: 0; width: 46px; height: var(--titlebar-h); padding: 0; border: 0; background: none; color: var(--ink-muted); cursor: var(--pointer-hand, pointer); }
  .close:hover { color: var(--ink); }
  .close:focus-visible { outline-offset: -4px; }
  .close svg { width: 10px; height: 10px; stroke: currentColor; }
</style>
