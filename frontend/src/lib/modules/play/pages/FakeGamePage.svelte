<script lang="ts">
  /**
   * Development only: a stand-in for the game that tests the reader. It acts out
   * each check on a canvas, sends that through a video like the capture card's,
   * and compares the reader's answers with what it acted out. The lines are
   * invented. See frontend/docs/modules/play.md, "The fake game".
   */
  import { onMount } from 'svelte';
  import { errorText } from '$lib/shared/api';
  import { closePlay, openFakeGame, readPicture, type View } from '../api';
  import { HEIGHT, WIDTH, painter } from '../fake/draw';
  import { judge, type Result, type Run } from '../fake/judge';
  import { checks, type Check, type Frame } from '../fake/scenario';
  import { pictureCopier } from '../picture';
  import { startReading, type Timing } from '../readLoop';

  const NOTHING: View = { subtitles: [], marks: [], wrong_script: false };
  const QUIET: Frame = { bubbles: [], menu: false, flash: false };
  const REASONS = { not_found: 'Not in the script', unsure: 'Not sure which line', not_translated: 'Not translated yet' };

  let video: HTMLVideoElement;
  let all = $state.raw<Check[]>([]);
  let results = $state<Record<string, Result>>({});
  let running = $state('');
  let message = $state('');
  let view = $state.raw<View>(NOTHING);
  let times = $state.raw<(Timing & { ocr_ms: number })[]>([]);
  let act: { frame: Check['frame']; began: number } | null = null;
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

  async function run(check: Check) {
    running = check.id;
    message = '';
    view = NOTHING;
    const record: Run = { readings: [], errors: [], openError: null };
    let session = 0;
    try {
      ({ session } = await openFakeGame(check.fault));
    } catch (e) {
      record.openError = message = errorText(e);
    }
    if (!record.openError) {
      if (gone) return void closePlay(session);
      const began = performance.now();
      act = { frame: check.frame, began };
      const stopReading = startReading({
        grab: () => copy(video),
        read: (picture) => readPicture(session, picture),
        onReading: (reading, timing) => {
          record.readings.push({ t: performance.now() - began, reading });
          view = reading.view;
          message = reading.problem ?? (view.wrong_script ? "The game's text does not match the script. Is it in Enhanced mode?" : '');
          if (reading.ocr_ms) times = [...times, { ...timing, ocr_ms: reading.ocr_ms }];
        },
        onError: (sentence) => {
          record.errors.push(sentence);
          message = sentence;
        },
      });
      await new Promise<void>((done) => {
        const timer = setTimeout(done, check.ms);
        stop = () => {
          clearTimeout(timer);
          done();
        };
      });
      stopReading();
      act = null;
      view = NOTHING;
      await closePlay(session);
      if (gone) return;
    }
    results = { ...results, [check.id]: judge(check, record) };
    running = '';
  }

  async function runAll() {
    results = {};
    times = [];
    for (const check of all) {
      if (gone) return;
      await run(check);
    }
  }

  let copy: ReturnType<typeof pictureCopier>;

  onMount(() => {
    copy = pictureCopier();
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
    const stream = canvas.captureStream(60);
    video.srcObject = stream;
    void video.play();
    // The game's own font must be there before the first line is typed.
    void Promise.all([openFakeGame(null), document.fonts.load('46px Literata')])
      .then(([game]) => {
        all = checks(game.lines);
        return closePlay(game.session);
      })
      .catch((e) => (message = errorText(e)));
    return () => {
      gone = true;
      cancelAnimationFrame(next);
      stream.getTracks().forEach((track) => track.stop());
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
    <button type="button" class="bc-btn bc-btn--primary" disabled={!!running || !all.length} onclick={runAll}>Run all</button>
  </header>

  <section class="screen">
    <!-- svelte-ignore a11y_media_has_caption -->
    <video bind:this={video} muted playsinline></video>
    <div class="under" aria-live="polite">
      {#each view.subtitles as s (s.bubble)}
        <p class="vi" class:older={s.older}><b>{s.speaker}</b> {s.text}</p>
      {/each}
      {#each view.marks as m (m.bubble)}
        <p class="mark">◆ {REASONS[m.reason]}</p>
      {/each}
      {#if message}<p class="message">{message}</p>{/if}
    </div>
  </section>

  <section class="numbers">
    <p role="status">{passed} of {all.length} passed</p>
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
  video { display: block; width: 100%; max-width: 860px; margin: 0 auto; aspect-ratio: 16 / 9; }
  .under { min-height: 96px; padding: var(--space-3) 0; text-align: center; }
  .under p { margin: 0 0 var(--space-1); }
  .vi { font-family: var(--font-read); font-size: 22px; line-height: 1.35; color: var(--ink); }
  .vi b { font-weight: 500; color: var(--gold); }
  .older { opacity: 0.55; }
  .mark { color: var(--ink-faint); }
  .message, .bad { color: var(--warn); }
  .numbers { display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-6); color: var(--ink-muted); }
  .numbers p { margin: 0; }
  table { width: 100%; margin-top: var(--space-4); border-collapse: collapse; }
  td { padding: 0 var(--space-3); border-top: 1px solid var(--line); }
</style>
