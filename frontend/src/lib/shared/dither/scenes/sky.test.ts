import { describe, expect, it } from 'vitest';
import { skyScene } from './sky';

const light = { x: 0.5, y: 0.5, on: 0 };
const pts = [
  { x: 0.25, y: 0.5 },
  { x: 0.75, y: 0.5 },
  { x: 0.5, y: 0.2 },
];

describe('skyScene', () => {
  it('makes only the selected star gold (above 1), the others stay lapis (at most 0.5)', () => {
    const s = skyScene(pts, [[0, 1]], 1, null);
    for (let t = 0; t < 10; t += 0.7) {
      expect(s(0.75, 0.5, t, light, 1)).toBeGreaterThan(1);
      expect(s(0.25, 0.5, t, light, 1)).toBeLessThanOrEqual(0.5);
      expect(s(0.5, 0.2, t, light, 1)).toBeLessThanOrEqual(0.5);
    }
  });

  it('brightens the lines of the selected star', () => {
    const lit = skyScene(pts, [[0, 1]], 0, null)(0.5, 0.5, 0, light, 1);
    const plain = skyScene(pts, [[0, 1]], 2, null)(0.5, 0.5, 0, light, 1);
    expect(lit).toBeGreaterThan(plain);
  });

  it('dims the stars Find does not match', () => {
    const all = skyScene(pts, [], null, null)(0.5, 0.2, 0, light, 1);
    const dimmed = skyScene(pts, [], null, new Set([0]))(0.5, 0.2, 0, light, 1);
    expect(dimmed).toBeLessThan(all);
  });

  it('twinkles over time', () => {
    const s = skyScene(pts, [], null, null);
    expect(s(0.25, 0.5, 0, light, 1)).not.toBe(s(0.25, 0.5, 2, light, 1));
  });
});
