import { describe, expect, it } from 'vitest';
import { LOGO_COVER, LOGO_EDGE, LOGO_LETTER, LOGO_RIBBON, rasterizeLogoParts } from './logo';

describe('rasterizeLogoParts', () => {
  it('without a canvas is empty', () => {
    const parts = rasterizeLogoParts(22);
    expect(parts.size).toBe(22);
    for (let row = 0; row < 22; row += 3) for (let col = 0; col < 22; col += 3) expect(parts.at(col, row)).toBe(0);
  });

  it('keeps the chosen geometry in a 64-unit box', () => {
    expect(LOGO_COVER).toEqual([[10, 14], [42, 5], [42, 51], [10, 60]]);
    expect(LOGO_EDGE).toEqual([[42, 5], [54, 10], [54, 55], [42, 51]]);
    expect(LOGO_RIBBON).toEqual([[46, 6.7], [50, 8.3], [50, 31], [48, 28.4], [46, 30.3]]);
  });

  it('sizes the B to the approved look', () => {
    expect(LOGO_LETTER).toEqual({
      text: 'B',
      x: 26,
      y: 50.5,
      font: '600 41px "Cormorant Garamond"',
      matrix: [1, -0.281, 0, 1, 0, 0],
    });
  });

  it('keeps the B inside the cover with 4 units to spare', () => {
    // Cormorant Garamond 600 B at 41 px: about 23.9 wide, 25.6 above the baseline.
    // Source: measured in the app's WebView (measureText), where the B at 32 px is
    // 18.6 wide with a 20 px ascent; scaled by 41/32 that is 23.9 × 25.6.
    const half = 23.9 / 2;
    const ascent = 25.6;
    const shear = -LOGO_LETTER.matrix[1];
    const [[x0, top0], [x1, top1]] = LOGO_COVER;
    const coverTop = (x: number) => top0 + ((top1 - top0) * (x - x0)) / (x1 - x0);
    const coverBottom = (x: number) => coverTop(x) + 46;
    for (const x of [LOGO_LETTER.x - half, LOGO_LETTER.x, LOGO_LETTER.x + half]) {
      expect(LOGO_LETTER.y - ascent - shear * x - coverTop(x)).toBeGreaterThanOrEqual(4);
      expect(coverBottom(x) - (LOGO_LETTER.y - shear * x)).toBeGreaterThanOrEqual(4);
    }
    expect(LOGO_LETTER.x - half - x0).toBeGreaterThanOrEqual(4);
    expect(x1 - (LOGO_LETTER.x + half)).toBeGreaterThanOrEqual(4);
  });
});
