import { describe, expect, it } from 'vitest';
import type { Mark, Reading, Shown } from '../api';
import { judge } from './judge';
import { checks, finished } from './scenario';
import { lines } from './testLines';

const area = { left: 0, top: 0, right: 1, bottom: 1 };
const get = (id: string) => checks(lines).find((c) => c.id === id)!;

/** Readings every 250 ms; `shows` says what is on screen at each time. */
function run(ms: number, shows: (t: number) => string[], more: (t: number) => Partial<Reading['view']> = () => ({})) {
  const readings = [];
  for (let t = 0; t <= ms; t += 250) {
    const texts = shows(t);
    const subtitles: Shown[] = texts.map((text, n) => ({ bubble: n, speaker: '', text, area, older: n < texts.length - 1 }));
    const view = { subtitles, marks: [] as Mark[], wrong_script: false, ...more(t) };
    readings.push({ t, reading: { view, ocr_ms: 30, restarts: 0, problem: null } });
  }
  return { readings, openError: null };
}

describe('judge', () => {
  const plain = get('plain');
  const [talk] = plain.talks;
  const vi = talk.line!.vi;
  const end = finished(talk);
  const good = (t: number) => (t >= end + 300 && t < talk.close + 1000 ? [vi] : []);

  it('passes a good run and measures the delay', () => {
    const result = judge(plain, run(plain.ms, good));
    expect(result).toMatchObject({ pass: true });
    expect(result.delays_ms[0]).toBeGreaterThanOrEqual(300);
    expect(result.delays_ms[0]).toBeLessThan(560);
  });

  it.each([
    ['a missing subtitle', () => [], /never shown/],
    ['a late subtitle', (t: number) => (t > end + 1500 && t < talk.close + 1000 ? [vi] : []), /after/],
    ['a wrong subtitle', (t: number) => (t >= end ? [vi, 'Dòng 9.'] : []), /wrong/],
    ['a stale subtitle', (t: number) => (t >= end + 300 ? [vi] : []), /wrong or old/],
    ['a subtitle that blinks', (t: number) => (good(t).length && Math.abs(t - end - 1000) > 130 ? [vi] : []), /disappeared/],
  ])('fails %s', (_, shows, why) => {
    const result = judge(plain, run(plain.ms, shows as (t: number) => string[]));
    expect(result.pass).toBe(false);
    expect(result.why).toMatch(why);
  });

  it('fails a mark where none belongs, and a missing or late one where it does', () => {
    const mark: Mark = { bubble: 1, area, reason: 'not_found', ids: [] };
    expect(judge(plain, run(plain.ms, good, (t) => ({ marks: t === 500 ? [mark] : [] }))).pass).toBe(false);
    const unknown = get('unknown');
    const done = finished(unknown.talks[0]);
    const marked = (after: number) => judge(unknown, run(unknown.ms, () => [], (t) => ({ marks: t >= done + after && t < unknown.talks[0].close ? [mark] : [] })));
    expect(marked(1300).pass).toBe(true);
    expect(marked(2300).pass).toBe(false);
    expect(marked(99999).pass).toBe(false);
  });

  it('wants the wrong-script message on and off again, and nowhere else', () => {
    const wrong = get('wrong_script');
    const last = wrong.talks.at(-1)!;
    const shows = (t: number) => (t >= finished(last) + 300 && t < last.close + 1000 ? [last.line!.vi] : []);
    const on = (t: number) => ({ wrong_script: t > last.start - 500 && t < finished(last) + 300 });
    expect(judge(wrong, run(wrong.ms, shows, on)).pass).toBe(true);
    expect(judge(wrong, run(wrong.ms, shows)).pass).toBe(false);
    expect(judge(plain, run(plain.ms, good, () => ({ wrong_script: true }))).pass).toBe(false);
  });

  it('wants the older of two subtitles dimmed', () => {
    const two = get('two');
    const [a, b] = two.talks;
    const shows = (t: number) => two.talks.filter((k) => t >= finished(k) + 300 && t < k.close + 900).map((k) => k.line!.vi);
    expect(judge(two, run(two.ms, shows)).pass).toBe(true);
    expect(judge(two, run(two.ms, (t) => shows(t).toReversed())).pass).toBe(false);
    expect(a.line!.vi).not.toBe(b.line!.vi);
  });

  it('wants the sentence about English when Windows has none', () => {
    const none = get('no_english');
    expect(judge(none, { readings: [], openError: 'Windows cannot read English text yet. ... add English ...' }).pass).toBe(true);
    expect(judge(none, { readings: [], openError: null }).pass).toBe(false);
    expect(judge(plain, { readings: [], openError: 'broken' }).pass).toBe(false);
  });
});
