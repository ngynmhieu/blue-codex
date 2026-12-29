import { describe, expect, it } from 'vitest';
import type { Mark, Reading, Shown } from '../api';
import { judge } from './judge';
import { checks, finished } from './scenario';
import { lines } from './testLines';

const area = { left: 0, top: 0, right: 1, bottom: 1 };
const get = (id: string) => checks(lines).find((c) => c.id === id)!;

/** Readings every 250 ms; `shows` says what is on screen at each time. */
function run(ms: number, shows: (t: number) => string[], more: (t: number) => Partial<Reading['view']> = () => ({}), reading: Partial<Reading> = {}) {
  const readings = [];
  for (let t = 0; t <= ms; t += 250) {
    const texts = shows(t);
    const subtitles: Shown[] = texts.map((text, n) => ({ bubble: n, speaker: '', text, area, older: n < texts.length - 1 }));
    const view = { subtitles, marks: [] as Mark[], wrong_script: false, ...more(t) };
    readings.push({ t, reading: { view, heard: [], ocr_ms: 30, restarts: 0, problem: null, ...reading } });
  }
  return { readings, errors: [] as string[], openError: null };
}

describe('judge', () => {
  describe('a fault of the card', () => {
    const unplug = get('unplug');
    const [before, after] = unplug.talks;
    const [message] = unplug.want.messages!;
    const both = (t: number) => [before, after].filter((k) => t >= finished(k) + 300 && t < k.close + 500).map((k) => k.line!.vi);
    const said = (from: number, to: number, text = message.text) =>
      Array.from({ length: unplug.ms / 100 }, (_, n) => n * 100).map((t) => ({ t, text: t >= from && t < to ? text : null }));
    const verdict = (messages: { t: number; text: string | null }[], shows = both, webcam = false) =>
      judge(unplug, { ...run(unplug.ms, shows), messages, webcam });
    const good = said(message.from + 100, message.to - 100);

    it('passes when the message comes, goes, and the next line is shown', () => {
      expect(verdict(good)).toMatchObject({ pass: true, why: '' });
    });

    it.each([
      ['a missing message', said(0, 0), both, false, /never said/],
      ['a late message', said(message.by + 200, message.to - 100), both, false, /came/],
      ['a message that stays', said(message.from + 100, 99_999), both, false, /still there/],
      ['another message', said(message.from + 100, message.to - 100, 'Something else.'), both, false, /Something else/],
      ['no subtitle after it', good, (t: number) => (t < message.from ? both(t) : []), false, /never shown/],
      ['an opened webcam', good, both, true, /webcam/],
    ])('fails %s', (_, messages, shows, webcam, why) => {
      const result = verdict(messages, shows, webcam);
      expect(result.pass).toBe(false);
      expect(result.why).toMatch(why);
    });
  });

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

  it('wants the reader to restart exactly where a fault is made', () => {
    for (const [id, restarts] of [['hang', 1], ['error', 1], ['plain', 0]] as const) {
      const check = get(id);
      const shows = (t: number) => check.talks.filter((k) => t >= finished(k) + 300 && t < k.close).map((k) => k.line!.vi);
      for (const n of [0, 1, 2]) {
        expect(judge(check, run(check.ms, shows, () => ({}), { restarts: n })).pass, `${id} ${n}`).toBe(n === restarts);
      }
    }
  });

  it('fails a failed read, a problem, and an empty subtitle', () => {
    const fine = run(plain.ms, good);
    expect(judge(plain, { ...fine, errors: ['Play is not open.'] }).why).toMatch(/Play is not open/);
    expect(judge(plain, run(plain.ms, good, () => ({}), { problem: 'Reading stopped.' })).pass).toBe(false);
    expect(judge(plain, run(plain.ms, (t) => (good(t).length ? good(t) : ['']))).pass).toBe(false);
  });

  it('lets narration stay for two seconds, but not next to the line after it, and never with a name', () => {
    const check = get('narration_then_line');
    const [title, line] = check.talks;
    const next = finished(line) + 300;
    const shows = (until: number) => (t: number) => [
      ...(t >= title.start + 300 && t < until ? [title.line!.vi] : []),
      ...(t >= next && t < line.close + 900 ? [line.line!.vi] : []),
    ];
    expect(judge(check, run(check.ms, shows(next)))).toMatchObject({ pass: true });
    expect(judge(check, run(check.ms, shows(next + 500))).why).toMatch(/stayed next to/);
    expect(judge(check, run(check.ms, shows(0))).why).toMatch(/never shown/);
    const named = run(check.ms, shows(next));
    named.readings.forEach((r) => r.reading.view.subtitles.forEach((s) => (s.speaker = 'Narration')));
    expect(judge(check, named).why).toMatch(/has a name/);
  });

  it('fails when nothing at all was read, also with menus', () => {
    const menu = get('menu');
    expect(judge(menu, run(menu.ms, () => [])).pass).toBe(false);
  });

  it('fails a short line that stays under a longer one', () => {
    const check = get('same_start');
    const [no, long] = check.talks;
    const until = (ms: number) => (t: number) =>
      t >= finished(long) + 300 && t < long.close ? [long.line!.vi] : t >= finished(no) + 600 && t < no.close + ms ? [no.line!.vi] : [];
    expect(judge(check, run(check.ms, until(1000))).pass).toBe(true);
    expect(judge(check, run(check.ms, until(3000))).why).toMatch(/wrong or old/);
  });

  it('wants the first of two subtitles marked as the older one', () => {
    const two = get('two');
    const [a, b] = two.talks;
    const shows = (t: number) => two.talks.filter((k) => t >= finished(k) + 300 && t < k.close + 900).map((k) => k.line!.vi);
    expect(judge(two, run(two.ms, shows)).pass).toBe(true);
    expect(judge(two, run(two.ms, (t) => shows(t).toReversed())).pass).toBe(false);
    expect(a.line!.vi).not.toBe(b.line!.vi);
  });

  it('wants the sentence about English when Windows has none', () => {
    const none = get('no_english');
    expect(judge(none, { readings: [], errors: [], openError: 'Windows cannot read English text yet. ... add English ...' }).pass).toBe(true);
    expect(judge(none, { readings: [], errors: [], openError: null }).pass).toBe(false);
    expect(judge(plain, { readings: [], errors: [], openError: 'broken' }).pass).toBe(false);
  });
});
