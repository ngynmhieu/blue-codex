import { describe, expect, it } from 'vitest';
import { BAYER8, tone } from '../bayer';
import { pageCard } from './pageCard';

const off = { x: 0.5, y: 0.5, on: 0 };
/** The card is a cover-sized 3:4 box (90×120 cells at the reference size). */
const A = 0.75;

describe('pageCard', () => {
  it('never reaches gold', () => {
    // Gold needs 2(L − 0.5) > t, easiest at the smallest threshold (see withoutGold.test.ts).
    const tMin = Math.min(...BAYER8.flat());
    const failures: { x: number; y: number; on: number; L: number }[] = [];
    for (const on of [0, 1])
      for (let y = 0; y < 1; y += 0.005)
        for (let x = 0; x < 1; x += 0.005) {
          const L = pageCard(x, y, 1, { x: 0.6, y: 0.4, on }, A);
          if (tone(L, tMin) === 2) failures.push({ x, y, on, L });
        }
    expect(failures).toEqual([]);
  });

  it('draws the + darker than the page around it', () => {
    expect(pageCard(46 / 90, 59 / 120, 0, off, A)).toBeLessThan(0.1);
    expect(pageCard(0.73, 0.49, 0, off, A)).toBeGreaterThan(0.3);
  });

  it('grows the + arms with the light', () => {
    // Just past the end of the right arm at rest (15 cells from the centre).
    const x = (46 + 15) / 90;
    expect(pageCard(x, 59 / 120, 0, off, A)).toBeGreaterThan(0.3);
    expect(pageCard(x, 59 / 120, 0, { x: 0.1, y: 0.1, on: 1 }, A)).toBeLessThan(0.1);
  });

  it('leaves the outside dark', () => {
    expect(pageCard(0.02, 0.5, 0, off, A)).toBeLessThan(0.1);
  });

  it('has no shelf under the page: the outside is exactly 0, even at the bottom', () => {
    for (const x of [0.02, 0.3, 0.5, 0.95]) expect(pageCard(x, 0.99, 0, off, A)).toBe(0);
  });

  it('cuts the bottom-right corner away', () => {
    expect(pageCard(0.84, 0.9, 0, off, A)).toBeLessThan(0.1);
  });
});
