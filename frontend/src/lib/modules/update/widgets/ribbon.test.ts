import { describe, expect, it } from 'vitest';
import { pageTop, type Light } from '$lib/shared/dither';
import { MIDDLE, NO_WORDS, rest, ribbon, type Look } from './ribbon';

const A = 1280 / 440;
const HALF = 1184 / 2560;
const light: Light = { x: 0.5, y: 0.5, on: 0 };
const LOOK: Look = { tip: false, gold: 2, pointed: false, pressed: false };

/** Every painted point after the ribbon has come to rest. */
function painted(look: Partial<Look>) {
  const scene = ribbon(NO_WORDS, { ...LOOK, ...look }, rest(), HALF);
  for (let t = 1; t < 6; t += 0.05) scene(0, 0, t, light, A);
  const points: { u: number; y: number; L: number }[] = [];
  for (let y = 0; y < 1; y += 0.005)
    for (let x = 0; x < 1; x += 0.002) {
      const L = scene(x, y, 6, light, A);
      if (L >= 0) points.push({ u: (x - 0.5) / HALF, y, L });
    }
  return points;
}
const gold = (points: { L: number }[]) => points.filter((p) => p.L > 0.5).length;

describe('ribbon', () => {
  it('lies on the right page only, and never above the paper', () => {
    const points = painted({});
    expect(points.length).toBeGreaterThan(500);
    expect(points.every(({ u, y }) => u > 0.6 && u < 0.85 && y >= pageTop(u))).toBe(true);
  });

  it('shows only a tip when it is put off', () => {
    const lowest = Math.max(...painted({ tip: true }).map((p) => p.y));
    expect(lowest).toBeGreaterThan(pageTop(MIDDLE));
    expect(lowest).toBeLessThan(pageTop(MIDDLE) + 0.12);
  });

  it('fills with gold from the top as the download runs', () => {
    const [none, half, all] = [0, 0.5, 1].map((share) => gold(painted({ gold: share, pressed: true })));
    expect(none).toBeLessThan(half);
    expect(half).toBeLessThan(all);
  });
});
