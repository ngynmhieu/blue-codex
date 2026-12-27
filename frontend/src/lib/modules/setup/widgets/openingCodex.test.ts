import { describe, expect, it } from 'vitest';
import { NO_PRINT, openingCodex, type Print } from './openingCodex';

const ASPECT = 760 / 480;
const still = { x: 0.5, y: 0.5, on: 0 };
const PRINT: Print = {
  letter: (x, y) => (Math.abs(x - 0.5) < 0.1 && Math.abs(y - 0.32) < 0.1 ? 1 : 0),
  ink: () => 0,
  gold: (x, y) => (x > 0.6 && x < 0.9 && y > 0.2 && y < 0.24 ? 1 : 0),
};
/** The columns (0..1) of the book and of its gold, over the whole window. */
function look(open: number, print = PRINT) {
  const scene = openingCodex(print, () => open);
  const book: number[] = [];
  const gold: number[] = [];
  for (let x = 0; x < 1; x += 0.01)
    for (let y = 0.5; y < 1; y += 0.01) {
      const L = scene(x, y, 0, still, ASPECT);
      expect(Number.isFinite(L)).toBe(true);
      if (L > 0.05) book.push(x);
      if (L >= 0.5) gold.push(x);
    }
  return { from: Math.min(...book), to: Math.max(...book), gold };
}

describe('openingCodex', () => {
  it('starts closed in the middle, with a gold letter', () => {
    const { from, to, gold } = look(0);
    expect((from + to) / 2).toBeCloseTo(0.5, 1);
    expect(to - from).toBeLessThan(0.5);
    expect(gold.length).toBeGreaterThan(0);
  });

  it('ends open over the window, with the gold line on the right page', () => {
    const { from, to, gold } = look(1);
    expect(from).toBeLessThan(0.06);
    expect(to).toBeGreaterThan(0.94);
    expect(Math.min(...gold)).toBeGreaterThan(0.5);
  });

  it('draws at every moment between, also before the fonts are there', () => {
    for (const open of [-1, 0.25, 0.5, 0.75, 2]) look(open, NO_PRINT);
  });
});
