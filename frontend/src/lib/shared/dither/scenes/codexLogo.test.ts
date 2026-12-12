import { describe, expect, it } from 'vitest';
import type { LogoPart, LogoParts } from '../logo';
import { codexLogo } from './codexLogo';
import type { Light } from './types';

const REST: Light = { x: 0.5, y: 0.5, on: 0 };
const FAR: Light = { x: 1, y: 1, on: 1 };

/** A 30-cell grid: left third cover, column 15 ribbon, a block letter at 3..6 × 20..25. */
function fakeParts(): LogoParts {
  return {
    size: 30,
    at(col, row): LogoPart {
      if (col >= 3 && col <= 6 && row >= 20 && row <= 25) return 4;
      if (col < 10) return 1;
      if (col === 15) return 3;
      if (col > 20) return 2;
      return 0;
    },
  };
}
const empty: LogoParts = { size: 16, at: () => 0 };
/** Centre of cell (col, row) in a 30-cell grid. */
const c = (n: number) => (n + 0.5) / 30;

describe('codexLogo', () => {
  it('is transparent off the book', () => {
    const scene = codexLogo(empty);
    for (let y = 0; y < 1; y += 0.13) for (let x = 0; x < 1; x += 0.13) expect(scene(x, y, 0, REST, 1)).toBe(-1);
  });

  it('letter is gold, ribbon and cover never gold', () => {
    const scene = codexLogo(fakeParts());
    for (const light of [REST, FAR]) {
      for (let row = 20; row <= 25; row++) expect(scene(c(4), c(row), 0, light, 1)).toBeGreaterThan(1);
      for (let row = 0; row < 30; row += 2) {
        expect(scene(c(15), c(row), 0, light, 1)).toBeLessThan(0.5);
        expect(scene(c(1), c(row), 0, light, 1)).toBeLessThan(0.5);
        expect(scene(c(8), c(row), 0, light, 1)).toBeLessThan(0.5);
      }
      expect(scene(c(18), c(5), 0, light, 1)).toBe(-1);
    }
  });

  it('is brightest toward the light', () => {
    const scene = codexLogo({ size: 30, at: () => 1 });
    expect(scene(0.1, 0.2, 0, REST, 1)).toBeGreaterThan(scene(0.6, 0.9, 0, REST, 1));
    // The pointer at the bottom right turns it round.
    expect(scene(0.6, 0.9, 0, FAR, 1)).toBeGreaterThan(scene(0.1, 0.2, 0, FAR, 1));
  });

  it('spans the strong ranges', () => {
    const cover = codexLogo({ size: 4, at: () => 1 });
    const page = codexLogo({ size: 4, at: () => 2 });
    const rib = codexLogo({ size: 4, at: () => 3 });
    // Right at the light: full lit; out of reach: the dark end.
    const at0: Light = { x: 0, y: 0, on: 1 };
    expect(cover(0, 0, 0, at0, 1)).toBeCloseTo(0.49);
    expect(page(0, 0, 0, at0, 1)).toBeCloseTo(1.08);
    expect(rib(0, 0, 0, at0, 1)).toBeCloseTo(0.46);
    const corner: Light = { x: 1, y: 1, on: 1 };
    expect(cover(0, 0, 0, corner, 1)).toBeCloseTo(0.12);
    expect(page(0, 0, 0, corner, 1)).toBeCloseTo(0.5);
    expect(rib(0, 0, 0, corner, 1)).toBeCloseTo(0.16);
  });

  it('samples parts by position at any resolution', () => {
    const scene = codexLogo(fakeParts());
    // Edge points stay inside the grid.
    expect(scene(0.99999, 0.5, 0, REST, 1)).toBeGreaterThanOrEqual(0.5);
    expect(scene(1, 1, 0, REST, 1)).toBeGreaterThanOrEqual(0.5);
  });
});
