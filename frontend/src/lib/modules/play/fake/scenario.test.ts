import { describe, expect, it } from 'vitest';
import { checks, finished } from './scenario';
import { lines } from './testLines';

describe('the checks', () => {
  const all = checks(lines);

  it('cover every fault of the design that the fake game tests', () => {
    expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
    const items = new Set(all.map((c) => c.item));
    for (const item of [9, 11, 12, 14, 15, 16, 17, 18, 19, 23, 24, 26, 34, 1, 2, 3, 4, 5, 6, 7, 42]) expect(items, `item ${item}`).toContain(item);
    expect(new Set(all.map((c) => c.fault))).toEqual(new Set([null, 'slow', 'hang', 'error', 'no_english']));
  });

  it('break the card only between two lines', () => {
    const faults = all.filter((c) => c.card.length && c.id !== 'small');
    expect(faults.length).toBe(7);
    for (const { card, talks, want } of faults) {
      expect(card[0].from).toBeGreaterThan(talks[0].close);
      expect(card.at(-1)!.to).toBeLessThan(talks[1].start);
      expect(want.shows.length).toBe(2);
    }
  });

  it('can draw every moment', () => {
    for (const check of all) for (let t = 0; t <= check.ms; t += 50) expect(() => check.frame(t)).not.toThrow();
  });

  it('shows narration whole at once, on the scene', () => {
    const { frame, talks: [told], want, ms } = all.find((c) => c.id === 'narration')!;
    expect(told.line!.plain).toBe(true);
    const [seen] = frame(told.start).bubbles;
    expect(seen.place).toBe('scene');
    expect(seen.text.replaceAll('\n', ' ')).toBe(told.text);
    expect(finished(told)).toBe(told.start);
    expect(want.shows[0].talk).toBe(told);
    expect(want.grace).toBeGreaterThan(2000);
    const flashes = Array.from({ length: ms / 50 }, (_, n) => n * 50).filter((t) => frame(t).flash);
    expect(flashes.length).toBeGreaterThan(0);
    expect(flashes.every((t) => t > told.start && t < told.close)).toBe(true);
  });

  it('types a line letter by letter, and pauses where asked', () => {
    const plain = all.find((c) => c.id === 'plain')!;
    const talk = plain.talks[0];
    const at = (t: number) => plain.frame(t).bubbles[0]?.text.replaceAll('\n', ' ') ?? null;
    expect(at(talk.start - 1)).toBeNull();
    expect(at(talk.start + 340)).toBe(talk.text.slice(0, 10));
    expect(at(finished(talk))).toBe(talk.text);
    expect(at(talk.close)).toBeNull();

    const pause = all.find((c) => c.id === 'pause')!;
    const texts = Array.from({ length: 100 }, (_, n) => pause.frame(n * 50).bubbles[0]?.text);
    expect(texts.filter((t) => t?.replaceAll('\n', ' ') === 'The first part ends here.').length).toBeGreaterThanOrEqual(20);
  });
});
