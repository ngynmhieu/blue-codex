<script lang="ts">
  /**
   * Development only (`npm run book`): the drawn book by itself, with invented pages. The
   * slider turns a page by hand, "Measure" turns twenty and says how smooth that was.
   */
  import { onMount } from 'svelte';
  import { PaperArt, grey, type DrawArt } from '$lib/shared/paper';
  import Book from '../widgets/Book.svelte';
  import type { Side } from '../book/stage';

  const SPREADS = 6;
  const OPENING: Record<Side, string[]> = {
    L: ['Who speaks, and to whom;', 'the names that never change;', 'the words a knight would use', 'to a princess, or a friend.'],
    R: ['Every line, read ahead,', 'Từng câu thoại, dịch sẵn,', 'shown under the picture', 'like subtitles, as you play.'],
  };
  const NAMES = ['The Long Thaw', 'Lanterns over Hollow Bay', "The Clockmaker's Winter", 'Moon over Arden', 'The Ninth Blade', 'Blue Giant'];

  let at = $state(0);
  let book: Book;
  let result = $state('');
  let busy = $state(false);

  /** A stand-in for a cover, until the stamps are built: a moon over hills. */
  const moon =
    (n: number): DrawArt =>
    (g, w, h) => {
      g.fillStyle = grey(20);
      g.fillRect(0, 0, w, h);
      const glow = g.createRadialGradient(w * 0.6, h * 0.3, w * 0.12, w * 0.6, h * 0.3, w * 0.8);
      glow.addColorStop(0, grey(110));
      glow.addColorStop(1, grey(20));
      g.fillStyle = glow;
      g.fillRect(4, 4, w - 8, h - 8);
      g.fillStyle = grey(8);
      g.beginPath();
      g.moveTo(4, h - 4);
      for (let x = 4; x <= w - 4; x += 4) g.lineTo(x, h * (0.68 + 0.08 * Math.sin(x / 11 + n * 2)));
      g.lineTo(w - 4, h - 4);
      g.fill();
    };
  const covers = NAMES.map((_, n) => moon(n));

  const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
  /** Goes to `to` in `ms`, and returns the time between each two frames. */
  function turn(to: number, ms: number): Promise<number[]> {
    const from = at;
    const began = performance.now();
    const gaps: number[] = [];
    let before = 0;
    return new Promise((done) => {
      const step = (now: number) => {
        if (before) gaps.push(now - before);
        before = now;
        const k = Math.min(1, Math.max(0, (now - began) / ms));
        at = from + (to - from) * (k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2);
        if (k < 1) requestAnimationFrame(step);
        else done(gaps);
      };
      requestAnimationFrame(step);
    });
  }

  async function measure() {
    busy = true;
    result = 'Turning 20 pages…';
    const long: number[] = [];
    const watch = new PerformanceObserver((list) => long.push(...list.getEntries().map((e) => e.duration)));
    watch.observe({ type: 'longtask' });
    at = 1;
    await wait(1500);
    long.length = 0;
    const gaps: number[] = [];
    let first = 0;
    for (let n = 0; n < 20; n++) {
      gaps.push(...(await turn(1 + ((n + 1) % 8 < 5 ? (n + 1) % 8 : 8 - ((n + 1) % 8)), 900)));
      await wait(250);
      if (n === 9) first = book.numbers().bytes;
    }
    const rest = book.numbers().draws;
    await wait(3000);
    const { draws, bytes, still } = book.numbers();
    watch.disconnect();
    gaps.sort((a, b) => a - b);
    const p95 = gaps[Math.floor(gaps.length * 0.95)];
    const worst = gaps[gaps.length - 1];
    const mb = (v: number) => (v / 1e6).toFixed(1);
    const good = !still && p95 <= 17.5 && worst <= 50 && bytes <= 40e6 && draws === rest;
    result = [
      still ? 'The graphics card does not draw here.' : good ? 'Good: all within the limits.' : 'Not within the limits.',
      `95 of 100 frames within ${p95.toFixed(1)} ms (limit 17), the slowest ${worst.toFixed(1)} ms (limit 50).`,
      `Longest stop: ${Math.round(Math.max(0, ...long))} ms (limit 50; 0 means none over 50).`,
      `Pictures: ${mb(first)} MB after 10 pages, ${mb(bytes)} MB after 20 (limit 40).`,
      `At rest: drawn ${draws - rest} times in 3 s (should be 0).`,
      `Window ${innerWidth} × ${innerHeight}, scaling ${Math.round(devicePixelRatio * 100)} %.`,
    ].join('\n');
    busy = false;
  }

  // tools/book/check.mjs works the page through this.
  onMount(() => {
    Object.assign(window, { devBook: { open: (n: number) => (at = n), pictures: () => book.numbers().pages } });
  });

  let card: WEBGL_lose_context | null = null;
  function lose() {
    card = document.querySelector('canvas')?.getContext('webgl2')?.getExtension('WEBGL_lose_context') ?? null;
    card?.loseContext();
  }
</script>

<div class="room">
  <Book bind:this={book} {at} spreads={SPREADS}>
    {#snippet page(n, side)}
      {#if n === 0}
        <div class="lines">
          {#each OPENING[side] as line, i (line)}<p class:gold={side === 'R' && i === 1}>{line}</p>{/each}
        </div>
      {:else}
        <p class="count">{side === 'L' ? `Spread ${n}` : ''}</p>
        <ul>
          {#each NAMES as name, i (name)}
            <li><span class="stamp"><PaperArt draw={covers[(i + n) % 6]} /></span>{name}</li>
          {/each}
        </ul>
        <p class="long quiet">Từng câu thoại, dịch sẵn: a long line of words that has to go on in a second row, to see that it breaks at the same place in both.</p>
      {/if}
    {/snippet}
  </Book>
</div>
<div class="tools">
  <label>Turn <input type="range" min="0" max={SPREADS - 1} step="0.001" bind:value={at} /></label>
  <button class="bc-link" onclick={measure} disabled={busy}>Measure</button>
  <button class="bc-link" onclick={lose}>Lose the graphics card</button>
  <button class="bc-link" onclick={() => card?.restoreContext()}>Give it back</button>
</div>
{#if result}<pre role="status">{result}</pre>{/if}

<style>
  .room { height: calc(100vh - var(--titlebar-h) - 48px); }
  .lines { container-type: inline-size; padding: 11.5% 12%; }
  .lines p { font-size: round(8.15cqw, 1px); line-height: 1.35; white-space: nowrap; }
  p { margin: 0; }
  .count { padding: 60px 8% 0; height: 90px; }
  ul { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px 4%; margin: 0; padding: 0 8%; list-style: none; text-align: center; }
  .stamp { position: relative; display: block; height: 190px; aspect-ratio: 3 / 4; margin: 0 auto 8px; }
  .long { padding: 20px 8%; }
  .tools { position: fixed; z-index: 2; left: 0; right: 0; bottom: 0; height: 48px; box-sizing: border-box; display: flex; gap: var(--space-8); padding: var(--space-2) var(--space-6); background: var(--night-100); }
  input { width: 320px; vertical-align: middle; accent-color: var(--lapis); }
  pre { position: fixed; z-index: 2; right: 0; bottom: 48px; margin: 0; padding: var(--space-4); background: var(--night-100); font: inherit; white-space: pre-line; }
</style>
