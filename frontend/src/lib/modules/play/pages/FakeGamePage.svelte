<script lang="ts">
  /**
   * Development only: a stand-in for the capture card and the game that tests Play.
   * It acts out each check on a canvas, plays that on the real stage as if it came
   * from the card, and compares what the reader and the page say with what it acted
   * out. The lines are invented. See frontend/docs/modules/play.md, "The fake game".
   */
  import { onMount } from 'svelte';
  import { errorText } from '$lib/shared/api';
  import { closePlay, openFakeGame, type Reading } from '../api';
  import { choose, type Choice } from '../card';
  import { fakeCard, type FakeCard } from '../fake/card';
  import { HEIGHT, WIDTH, painter } from '../fake/draw';
  import { judge, type Result, type Run } from '../fake/judge';
  import { checks, type Check, type Frame } from '../fake/scenario';
  import { subtitleFonts } from '../fonts';
  import type { Timing } from '../readLoop';
  import Stage from '../widgets/Stage.svelte';

  const QUIET: Frame = { bubbles: [], menu: false, flash: false };

  let screen: HTMLElement;
  let card = $state.raw<FakeCard>()!;
  let all = $state.raw<Check[]>([]);
  let results = $state<Record<string, Result>>({});
  let running = $state('');
  let problem = $state('');
  /** What is on the stage now; nothing between the checks. */
  let playing = $state.raw<{ choice: Choice; session: number } | null>(null);
  let times = $state.raw<(Timing & { ocr_ms: number })[]>([]);
  let act: { frame: Check['frame']; began: number } | null = null;
  let record: Run = { readings: [], errors: [], openError: null };
  let gone = false;
  /** Ends the check that is running now. */
  let stop = () => {};

  const middle = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
  const summary = (values: number[]) =>
    values.length ? `${Math.round(middle(values))} ms usual, ${Math.round(Math.max(...values))} ms at most` : 'none yet';
  const delays = $derived(
    all.filter((c) => !c.fault && c.id !== 'short').flatMap((c) => results[c.id]?.delays_ms ?? []),
  );
  const passed = $derived(Object.values(results).filter((r) => r.pass).length);

  function onreading(reading: Reading, timing: Timing) {
    if (!act) return;
    record.readings.push({ t: performance.now() - act.began, reading });
    if (reading.ocr_ms) times = [...times, { ...timing, ocr_ms: reading.ocr_ms }];
  }

  async function run(check: Check) {
    running = check.id;
    problem = '';
    record = { readings: [], errors: [], openError: null, messages: [] };
    let session = 0;
    try {
      ({ session } = await openFakeGame(check.fault));
    } catch (e) {
      record.openError = errorText(e);
    }
    if (!record.openError) {
      if (gone) return void closePlay(session);
      card.fail(null);
      const choice = choose(await card.list(), null)!;
      const began = performance.now();
      act = { frame: check.frame, began };
      const later = (ms: number, what: () => void) => setTimeout(what, ms);
      const timers = check.card.flatMap(({ fault, from, to }) => {
        if (from === 0) card.fail(fault);
        return [...(from ? [later(from, () => card.fail(fault))] : []), later(to, () => card.fail(null))];
      });
      // The page's own button, as the user would press it.
      if (check.retry) timers.push(later(check.retry, () => screen.querySelector<HTMLButtonElement>('.message button')?.click()));
      const listening = setInterval(() => {
        const text = screen.querySelector('.message p')?.textContent ?? null;
        record.messages!.push({ t: performance.now() - began, text });
      }, 100);
      playing = { choice, session };
      await new Promise<void>((done) => {
        timers.push(later(check.ms, done));
        stop = done;
      });
      timers.forEach(clearTimeout);
      clearInterval(listening);
      act = null;
      playing = null;
      record.webcam = card.webcam();
      await closePlay(session);
      if (gone) return;
    }
    results = { ...results, [check.id]: judge(check, record) };
    running = '';
  }

  async function runAll(some: Check[]) {
    results = {};
    times = [];
    for (const check of some) {
      if (gone) return;
      await run(check);
    }
  }

  onMount(() => {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const paint = painter(canvas.getContext('2d')!);
    let next = 0;
    const draw = () => {
      const t = performance.now();
      paint(act ? act.frame(t - act.began) : QUIET, t);
      next = requestAnimationFrame(draw);
    };
    draw();
    card = fakeCard(canvas);
    // The game's own font must be there before the first line is typed.
    void Promise.all([openFakeGame(null), document.fonts.load('46px Literata'), subtitleFonts()])
      .then(([game]) => {
        all = checks(game.lines);
        return closePlay(game.session);
      })
      .catch((e) => (problem = errorText(e)));
    return () => {
      gone = true;
      cancelAnimationFrame(next);
      card.end();
      stop();
    };
  });
</script>

<main>
  <header>
    <div>
      <p class="bc-label">Development</p>
      <h1>The fake game</h1>
    </div>
    <div class="runs">
      <button type="button" class="bc-btn bc-btn--primary" disabled={!!running || !all.length} onclick={() => runAll(all.filter((c) => !c.card.length))}>Run the reader checks</button>
      <button type="button" class="bc-btn bc-btn--outline" disabled={!!running || !all.length} onclick={() => runAll(all.filter((c) => c.card.length))}>Run the card checks</button>
    </div>
  </header>

  <section class="screen" bind:this={screen}>
    {#if playing}
      <Stage source={card} {...playing} onleave={() => stop()} {onreading} onerror={(sentence) => record.errors.push(sentence)} />
    {/if}
  </section>
  {#if problem}<p class="bad">{problem}</p>{/if}

  <section class="numbers">
    <p role="status">{passed} of {Object.keys(results).length} passed</p>
    <p>Last letter to subtitle: {summary(delays)}</p>
    <p>Copying: {summary(times.map((t) => t.copy_ms))}</p>
    <p>OCR: {summary(times.map((t) => t.ocr_ms))}</p>
    <p>Sending to answer: {summary(times.map((t) => t.reply_ms))}</p>
  </section>

  <table>
    <tbody>
      {#each all as check (check.id)}
        {@const result = results[check.id]}
        <tr>
          <td>
            <button type="button" class="bc-btn bc-btn--ghost" disabled={!!running} onclick={() => run(check)}>Run</button>
          </td>
          <td>{check.title}</td>
          <td class:bad={result && !result.pass}>
            {running === check.id ? 'Running' : !result ? '' : result.pass ? 'Passed' : `Failed: ${result.why}`}
          </td>
          <td>{result?.delays_ms.map((d) => `${d} ms`).join(', ') ?? ''}</td>
        </tr>
      {/each}
    </tbody>
  </table>
</main>

<style>
  main { max-width: 1200px; margin: 0 auto; padding: var(--space-6); font-family: var(--font-ui); }
  header { display: flex; justify-content: space-between; align-items: end; }
  h1 { margin: var(--space-2) 0 var(--space-4); font-family: var(--font-display); font-weight: 400; font-size: 40px; line-height: 1; }
  .runs { display: flex; gap: var(--space-2); margin-bottom: var(--space-4); }
  .screen { --stage-height: 484px; max-width: 860px; height: 484px; margin: 0 auto; background: var(--night-000); }
  .bad { color: var(--warn); }
  .numbers { display: flex; margin-top: var(--space-4); flex-wrap: wrap; gap: var(--space-1) var(--space-6); color: var(--ink-muted); }
  .numbers p { margin: 0; }
  table { width: 100%; margin-top: var(--space-4); border-collapse: collapse; }
  td { padding: 0 var(--space-3); border-top: 1px solid var(--line); }
</style>
