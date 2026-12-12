import { describe, expect, it } from 'vitest';
import { NO_TEXT, type PageText } from '../pageText';
import { BOOK_ASPECT, codexPage } from './codexPage';

const off = { x: 0.5, y: 0.5, on: 0 };
const A = 720 / 245;

describe('codexPage', () => {
  it('with NO_TEXT has no gold', () => {
    const scene = codexPage(NO_TEXT);
    const failures: { x: number; y: number; on: number; L: number }[] = [];
    for (const on of [0, 1])
      for (let y = 0; y < 1; y += 0.005)
        for (let x = 0; x < 1; x += 0.005) {
          const L = scene(x, y, 2, { x: 0.6, y: 0.7, on }, A);
          if (L >= 0.5) failures.push({ x, y, on, L });
        }
    expect(failures).toEqual([]);
  });

  it('paints gold where the gold mask is, complete at rest', () => {
    const text: PageText = {
      ink: () => 0,
      gold: (u, r) => (u >= 0.2 && u <= 0.6 && r >= 0.2 && r <= 0.25 ? 1 : 0),
      goldSpan: [0.2, 0.6],
    };
    const scene = codexPage(text);
    const gold: { x: number; y: number }[] = [];
    for (let y = 0; y < 1; y += 0.005)
      for (let x = 0; x < 1; x += 0.005) if (scene(x, y, 0, off, A) > 1) gold.push({ x, y });
    expect(gold.length).toBeGreaterThan(0);
    // With the light on, the write starts again at t = 0, so none of it is written yet.
    const lit = { x: 0.5, y: 0.5, on: 1 };
    expect(gold.filter((p) => scene(p.x, p.y, 0, lit, A) >= 0.5)).toEqual([]);
  });

  it('writes the gold line across its measured span while the light is on', () => {
    const text: PageText = {
      ink: () => 0,
      gold: (u, r) => (u >= 0.2 && u <= 0.6 && r >= 0.2 && r <= 0.25 ? 1 : 0),
      goldSpan: [0.2, 0.6],
    };
    const scene = codexPage(text);
    const lit = { x: 0.5, y: 0.5, on: 1 };
    // Half way through the write (write = 0.3·t = 0.5): gold up to u = 0.4, ink after.
    const t = 0.5 / 0.3;
    // r = 0.22 sits at y = 1.1 + vt + 0.22·(vb − vt); u = 0.35 and 0.45 are x = 0.5 + 0.56·u.
    const yAt = (u: number) => {
      const vt = -0.42 - 0.12 * Math.sin(Math.PI * u) + 0.05 * u;
      const vb = 0.42 - 0.05 * Math.sin(Math.PI * u);
      return 1.1 + vt + 0.22 * (vb - vt);
    };
    expect(scene(0.5 + 0.56 * 0.35, yAt(0.35), t, lit, A)).toBeGreaterThan(1);
    expect(scene(0.5 + 0.56 * 0.45, yAt(0.45), t, lit, A)).toBeLessThan(0.5);
  });

  it('fades at the bottom, but only over the last 7 %', () => {
    expect(codexPage(NO_TEXT)(0.3, 0.999, 0, off, A)).toBeLessThan(0.1);
    // The lowest rows of writing sit around y 0.9: the paper there is not dimmed yet.
    expect(codexPage(NO_TEXT)(0.3, 0.93, 0, off, A)).toBeGreaterThan(0.35);
  });

  it('keeps the book its shape on a window wider than BOOK_ASPECT', () => {
    const scene = codexPage(NO_TEXT);
    // At BOOK_ASPECT the book spans 0.56 of the width each side of the gutter.
    expect(scene(0.5 + 0.56 * 0.9, 0.9, 0, off, BOOK_ASPECT)).toBeGreaterThan(0.3);
    // Twice as wide: the book is half the fraction of the width, the same size in height units.
    const wide = 2 * BOOK_ASPECT;
    expect(scene(0.5 + 0.28 * 0.9, 0.9, 0, off, wide)).toBeGreaterThan(0.3);
    expect(scene(0.5 + 0.56 * 0.9, 0.9, 0, off, wide)).toBeLessThan(0.1);
    // Narrower windows are unchanged.
    expect(scene(0.5 + 0.56 * 0.9, 0.9, 0, off, 2)).toBe(scene(0.5 + 0.56 * 0.9, 0.9, 0, off, BOOK_ASPECT));
  });

  it('leaves the sky above the book dark between the stars', () => {
    let lit = 0;
    let n = 0;
    for (let y = 0; y < 0.4; y += 0.01)
      for (let x = 0; x < 1; x += 0.01) {
        n++;
        if (codexPage(NO_TEXT)(x, y, 1, off, A) > 0.004) lit++;
      }
    expect(lit / n).toBeLessThan(0.15);
  });
});
