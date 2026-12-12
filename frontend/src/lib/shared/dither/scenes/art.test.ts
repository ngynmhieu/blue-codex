import { describe, expect, it } from 'vitest';
import { book } from './book';
import { skyScene } from './sky';
import { stars } from './stars';
import type { Scene } from './types';

const dark = { x: 0.5, y: 0.5, on: 0 };

/** Share of grid points in the band y0..y1 whose brightness would light a cell (> 0.004). */
function litShare(scene: Scene, y0: number, y1: number, t = 1): number {
  let lit = 0;
  let n = 0;
  for (let y = y0; y < y1; y += 0.005)
    for (let x = 0; x < 1; x += 0.005) {
      n++;
      if (scene(x, y, t, dark, 1.33) > 0.004) lit++;
    }
  return lit / n;
}

describe('night ground', () => {
  it('the hero stars leave the sky between them black (no dot lattice), with a faint band at the bottom', () => {
    expect(litShare(stars, 0, 0.8)).toBeLessThan(0.15); // only the stars' own small dots; the old base lit 100%
    expect(stars(0.5, 0.99, 1, dark, 1.33)).toBeGreaterThan(0.1);
  });

  it('the Cast sky leaves the open sky black', () => {
    const sky = skyScene([{ x: 0.3, y: 0.4 }, { x: 0.7, y: 0.5 }], [[0, 1]], null, null);
    expect(litShare(sky, 0, 0.8)).toBeLessThan(0.05);
  });
});

describe('book', () => {
  /** Count of gold (≥ 1) points on the right page at time t. */
  const goldOnPage = (t: number, on = 0) => {
    let n = 0;
    for (let y = 0.3; y < 0.86; y += 0.002) for (let x = 0.5; x < 0.8; x += 0.002) if (book(x, y, t, { ...dark, on }, 1.33) >= 1) n++;
    return n;
  };

  it('at rest the gloss line is complete, whatever the time', () => {
    const full = goldOnPage(0.5);
    expect(full).toBeGreaterThan(0);
    for (const t of [0.1, 1.3, 2.2, 3.7]) expect(goldOnPage(t)).toBe(full);
  });

  it('with the lantern on, the line rewrites itself', () => {
    expect(goldOnPage(0.3, 1)).toBeLessThan(goldOnPage(0.3, 0));
  });
});
