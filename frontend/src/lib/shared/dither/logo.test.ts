import { describe, expect, it } from 'vitest';
import { LOGO_COVER, LOGO_EDGE, LOGO_RIBBON, rasterizeLogoParts } from './logo';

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
});
