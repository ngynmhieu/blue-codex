import { describe, expect, it } from 'vitest';
import type { Area } from './api';
import { place, type Line } from './place';

const PICTURE = { width: 1920, height: 1080 };
const english = (top: number, bottom: number): Area => ({ left: 300, top, right: 1500, bottom });
/** A line that needs `rows` rows at 36 px, and one less from `shrinks` down. */
const line = (bubble: number, rows: number, o: { older?: boolean; shrinks?: number } = {}): Line => ({
  bubble, older: o.older ?? false, rows: (size) => (size <= (o.shrinks ?? 0) ? rows - 1 : rows),
});

describe('place', () => {
  it('centres one line of one or two rows in the band', () => {
    const one = place([line(1, 1)], [english(750, 850)], PICTURE);
    expect(one).toMatchObject({ bubbles: [1], size: 36 });
    expect(one.top).toBeCloseTo(962 + (112 - 47.52) / 2);
    const two = place([line(1, 2)], [english(750, 850)], PICTURE);
    expect(two.size).toBe(36);
    expect(two.top).toBeCloseTo(962 + (112 - 95.04) / 2);
  });

  it('shrinks a long line only as far as it must', () => {
    expect(place([line(1, 3, { shrinks: 31 })], [], PICTURE)).toMatchObject({ bubbles: [1], size: 31 });
  });

  it('keeps two short lines, and only the newer of two long ones', () => {
    expect(place([line(1, 1, { older: true }), line(2, 1)], [], PICTURE).bubbles).toEqual([1, 2]);
    expect(place([line(1, 2, { older: true }), line(2, 1)], [], PICTURE)).toMatchObject({ bubbles: [2], size: 36 });
    expect(place([line(1, 1, { older: true }), line(2, 2)], [], PICTURE).bubbles).toEqual([2]);
  });

  it('stays under English in the lower half, whatever is above', () => {
    const low = place([line(1, 1)], [english(900, 990)], PICTURE);
    expect(low.bubbles).toEqual([1]);
    expect(low.top).toBeGreaterThanOrEqual(998);
    expect(place([line(1, 1)], [english(180, 300)], PICTURE)).toEqual(place([line(1, 1)], [], PICTURE));
  });

  it('shows nothing rather than cover English', () => {
    expect(place([line(1, 1)], [english(900, 1060)], PICTURE).bubbles).toEqual([]);
  });

  it('scales a smaller picture first', () => {
    const small = place([line(1, 1)], [english(600, 660)], { width: 1280, height: 720 });
    expect(small).toEqual(place([line(1, 1)], [english(900, 990)], PICTURE));
  });
});
