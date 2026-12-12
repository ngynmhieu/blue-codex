import { describe, expect, it } from 'vitest';
import { COVER_H, COVER_W } from './convert';
import { lightMapScene } from './lightmap';

const N = COVER_W * COVER_H;
/** A ramp: 0 at the top-left to 255 at the bottom-right, row by row. */
const ramp = Uint8Array.from({ length: N }, (_, i) => Math.floor((i * 256) / N));
const dark = { x: 0.5, y: 0.5, on: 0 };

/** Samples the scene at every cell centre of the map. */
const sample = (scene: ReturnType<typeof lightMapScene>, light = dark) => {
  const out: number[] = [];
  for (let y = 0; y < COVER_H; y++)
    for (let x = 0; x < COVER_W; x++) out.push(scene((x + 0.5) / COVER_W, (y + 0.5) / COVER_H, 0, light, 0.75));
  return out;
};

describe('lightMapScene', () => {
  it('gold 0.05: 5% ± 1% of the positions reach the gold band', () => {
    const L = sample(lightMapScene(ramp, 0.05));
    const share = L.filter((v) => v >= 0.82).length / L.length;
    expect(share).toBeGreaterThan(0.04);
    expect(share).toBeLessThan(0.06);
  });

  it('pure black never turns gold, even when most of the map is black', () => {
    const map = new Uint8Array(N);
    map.fill(200, N - 100);
    const L = sample(lightMapScene(map, 0.05));
    expect(L.filter((v) => v >= 0.82).length).toBe(100);
  });

  it('a saturated top (30% at 255) never turns more than 1.5× the gold share gold', () => {
    const map = Uint8Array.from({ length: N }, (_, i) => (i >= N * 0.7 ? 255 : Math.floor((i / (N * 0.7)) * 255)));
    const L = sample(lightMapScene(map, 0.05));
    expect(L.filter((v) => v >= 0.82).length / N).toBeLessThanOrEqual(0.075);
  });

  it('a tied bin at the cut steps up to the next bin', () => {
    // 90% at 100, 10% at 200: gold 0.05 lands in the 200 bin (10% > 7.5%), so no gold.
    const map = new Uint8Array(N).fill(100);
    map.fill(200, N * 0.9);
    expect(sample(lightMapScene(map, 0.05)).filter((v) => v >= 0.82).length).toBe(0);
    // 3% at 200 and 3% at 220: the cut is the 200 bin, 6% at or above it, kept.
    const map2 = new Uint8Array(N).fill(100);
    map2.fill(200, N * 0.94);
    map2.fill(220, N * 0.97);
    const share = sample(lightMapScene(map2, 0.05)).filter((v) => v >= 0.82).length / N;
    expect(share).toBeCloseTo(0.06, 3);
  });

  it('gold 0: no position reaches 0.82', () => {
    const L = sample(lightMapScene(ramp, 0));
    expect(Math.max(...L)).toBeLessThan(0.82);
  });

  it('reads the map with nearest sampling', () => {
    const map = new Uint8Array(N);
    map[0] = 255;
    const s = lightMapScene(map, 0);
    expect(s(0.001, 0.001, 0, dark, 0.75)).toBeCloseTo(0.49);
    expect(s(1.5 / COVER_W, 0.5 / COVER_H, 0, dark, 0.75)).toBe(0);
    expect(s(1, 1, 0, dark, 0.75)).toBe(0);
  });

  it('the lantern lifts the dark and lapis tones near the light, never gold', () => {
    const map = new Uint8Array(N).fill(100);
    map.fill(255, N - 2000);
    const s = lightMapScene(map, 0.03);
    const lit = { x: 0.5, y: 0.5, on: 1 };
    const base = s(0.5, 0.5, 0, dark, 0.75);
    expect(s(0.5, 0.5, 0, lit, 0.75)).toBeCloseTo(base + 0.16);
    expect(s(0.05, 0.05, 0, lit, 0.75)).toBeLessThan(base + 0.02);
    const gold = s(0.999, 0.999, 0, dark, 0.75);
    expect(gold).toBeGreaterThanOrEqual(0.82);
    expect(s(0.999, 0.999, 0, { x: 0.999, y: 0.999, on: 1 }, 0.75)).toBe(gold);
  });
});
