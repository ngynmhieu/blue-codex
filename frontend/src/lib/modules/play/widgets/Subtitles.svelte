<script lang="ts">
  /**
   * The subtitles over the game: film style, nothing drawn behind the words but a
   * soft shadow that follows the scene's brightness. See styling_guidelines.md,
   * "Subtitles over the game".
   */
  import { onMount, untrack } from 'svelte';
  import type { Mark, View } from '../api';
  import { LAYER, ROW, place, type Placed } from '../place';
  import { brightnessBehind } from '../shadow';

  interface Box {
    left: number;
    top: number;
    width: number;
    height: number;
  }
  /** `box` is where the picture itself is, inside the stage. */
  let { view, video, box }: { view: View; video: HTMLVideoElement; box: Box } = $props();

  // A line that is not in the script says nothing: menus and signs are read too. It is in the log.
  const REASONS: Record<Exclude<Mark['reason'], 'not_found'>, string> = {
    not_translated: 'No translation yet',
    unsure: 'Not sure which line',
  };
  const MEASURE_EVERY_MS = 500;

  let probe: HTMLParagraphElement;
  let words = $state<HTMLDivElement>();
  let fonts = $state(0);
  let placed = $state.raw<Placed>({ bubbles: [], size: 36, top: 962 });
  let shadow = $state(1);

  const mark = $derived(view.subtitles.length ? undefined : view.marks.findLast((m) => m.reason !== 'not_found'));
  const lines = $derived(view.subtitles.filter((s) => placed.bubbles.includes(s.bubble)));

  /** Rows are counted on a hidden copy, so they match what the browser will do. */
  function rows(speaker: string, text: string, size: number) {
    probe.style.fontSize = `${size}px`;
    const [name, words] = probe.children;
    [name.textContent, words.textContent] = [speaker, text];
    const height = probe.offsetHeight;
    [name.textContent, words.textContent] = ['', ''];
    return Math.max(1, Math.round(height / (size * ROW)));
  }

  $effect(() => {
    void fonts;
    const english = [...view.subtitles, ...view.marks].map((s) => s.area);
    const wanted = mark
      ? [{ bubble: mark.bubble, older: false, rows: () => 1 }]
      : view.subtitles.map((s) => ({ bubble: s.bubble, older: s.older, rows: (size: number) => rows(s.speaker, s.text, size) }));
    placed = place(wanted, english, { width: video.videoWidth, height: video.videoHeight });
  });

  const behind = brightnessBehind();
  function measure() {
    if (!words || !video.videoWidth) return;
    const scale = video.videoWidth / LAYER.width;
    // The middle of the picture, where the words are.
    shadow = behind(video, 360 * scale, placed.top * scale, 1200 * scale, Math.max(1, words.offsetHeight) * scale);
  }
  // Measured before the words are painted, then again while they show.
  $effect(() => {
    void placed;
    void words;
    untrack(measure);
  });

  onMount(() => {
    const timer = setInterval(measure, MEASURE_EVERY_MS);
    const again = () => fonts++;
    document.fonts?.addEventListener('loadingdone', again);
    return () => {
      clearInterval(timer);
      document.fonts?.removeEventListener('loadingdone', again);
    };
  });
</script>

<div
  class="layer"
  style:left="{box.left}px"
  style:top="{box.top}px"
  style:width="{LAYER.width}px"
  style:height="{LAYER.height}px"
  style:transform="scale({box.width / LAYER.width})"
>
  <p class="line probe" bind:this={probe} aria-hidden="true"><b></b> <span></span></p>
  {#if mark || lines.length}
    <div class="words" bind:this={words} style:top="{placed.top}px" style:font-size="{placed.size}px" style:--k={shadow}>
      {#if mark}
        {#if placed.bubbles.length}<p class="line mark">{REASONS[mark.reason as keyof typeof REASONS]}</p>{/if}
      {:else}
        {#each lines as s (s.bubble)}
          <p class="line" class:older={s.older}>{#if s.speaker}<b>{s.speaker}</b>{' '}{/if}<span lang="vi">{s.text}</span></p>
        {/each}
      {/if}
    </div>
  {/if}
</div>

<style>
  .layer { position: absolute; transform-origin: 0 0; pointer-events: none; overflow: hidden; }
  .words {
    position: absolute; left: 0; right: 0; text-align: center;
    text-shadow:
      0 1px 2px rgb(var(--subtitle-shadow) / calc(0.55 + 0.4 * var(--k))),
      0 0 5px rgb(var(--subtitle-shadow) / calc(0.35 + 0.6 * var(--k))),
      0 0 11px rgb(var(--subtitle-shadow) / calc(0.2 + 0.7 * var(--k))),
      0 2px 20px rgb(var(--subtitle-shadow) / calc(0.1 + 0.75 * var(--k))),
      0 3px 34px rgb(var(--subtitle-shadow) / calc(0.65 * var(--k)));
    transition: text-shadow var(--dur-hover);
  }
  .line {
    margin: 0; padding: 0 130px; font-family: var(--font-subtitle); font-weight: 500; line-height: 1.32;
    color: var(--subtitle-ink); text-wrap: balance; animation: come var(--dur-hover) ease-out;
  }
  .line b { margin-right: 0.2em; font: 700 1.139em/1 var(--font); letter-spacing: 0.01em; color: var(--gold-bright); }
  .older, .older b { color: var(--subtitle-old); }
  .mark { font-family: var(--font-mark); font-size: 26px; font-stretch: 75%; color: var(--subtitle-mark); }
  .probe { position: absolute; left: 0; right: 0; visibility: hidden; text-align: center; animation: none; }
  @keyframes come { from { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .line { animation: none; } .words { transition: none; } }
</style>
