import { describe, expect, it } from 'vitest';
import { NO_TEXT, PAGE_LINES, lineOrigin, maskSize, rasterizePageText } from './pageText';

describe('rasterizePageText', () => {
  it('without a canvas returns empty text', () => {
    const text = rasterizePageText(PAGE_LINES, { width: 1280, height: 440 });
    expect(text).toBe(NO_TEXT);
    for (const [u, r] of [
      [-0.5, 0.12],
      [0.3, 0.21],
      [0.9, 0.4],
      [0, 0],
    ])
      expect([text.ink(u, r), text.gold(u, r)]).toEqual([0, 0]);
    expect(text.goldSpan).toEqual([0, 0]);
  });

  it('has four lines a side, the second on the right in gold', () => {
    expect(PAGE_LINES.filter((l) => l.side === 'left')).toHaveLength(4);
    expect(PAGE_LINES.filter((l) => l.gold)).toEqual([
      { text: 'Từng câu thoại, dịch sẵn,', side: 'right', row: 1, gold: true },
    ]);
  });

  it('sizes the mask to the book, one pixel per CSS pixel, and the font to the hero', () => {
    // The book's width across, 0.42 of the hero's height down, 28 px of font at a 440 px tall hero.
    expect(maskSize({ width: 1184, height: 440 })).toEqual({ width: 1184, height: 185, fontPx: 28 });
    expect(maskSize({ width: 864.4, height: 300 })).toEqual({ width: 864, height: 126, fontPx: 19 });
    expect(maskSize({ width: 0, height: 440 })).toEqual({ width: 0, height: 185, fontPx: 28 });
  });

  it('places each line at its page margin and row baseline', () => {
    const size = maskSize({ width: 1120, height: 440 }); // 1120 × 185
    // Left lines start at u = -0.80, right lines at u = 0.14; baselines at r = 0.10 + row·0.085.
    const left = lineOrigin({ text: '', side: 'left', row: 0 }, size);
    expect(left.x).toBeCloseTo(112);
    expect(left.y).toBe(37);
    // The left start stays inside the stacked page edges (|u| > 0.965) at any book width.
    expect(112 / 1120).toBeGreaterThan((1 - 0.965) / 2);
    const right = lineOrigin({ text: '', side: 'right', row: 3 }, size);
    expect(right.x).toBeCloseTo(638.4);
    expect(right.y).toBeCloseTo(131.35);
  });
});
