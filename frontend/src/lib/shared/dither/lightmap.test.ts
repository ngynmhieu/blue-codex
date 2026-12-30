import { describe, expect, it } from 'vitest';
import { COVER_H, COVER_W } from './convert';
import { bandShare, coverLight, lightMapScene, wideCover } from './lightmap';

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

  it('30% at 255, gold 0.05: the whole 255 plateau is gold (ties at the cut included)', () => {
    const top = N - Math.floor(N * 0.7);
    const map = Uint8Array.from({ length: N }, (_, i) => (i >= N * 0.7 ? 255 : Math.floor((i / (N * 0.7)) * 255)));
    const L = sample(lightMapScene(map, 0.05));
    expect(L.filter((v) => v >= 0.82).length).toBe(top);
  });

  it('the floor still holds: an all-black map has no gold at any share', () => {
    const map = new Uint8Array(N);
    for (const gold of [0.05, 0.5, 1]) {
      expect(Math.max(...sample(lightMapScene(map, gold)))).toBeLessThan(0.82);
    }
    // A flat map is one plateau at its darkest value: no gold either.
    expect(Math.max(...sample(lightMapScene(new Uint8Array(N).fill(128), 0.05)))).toBeLessThan(0.82);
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
    const s = lightMapScene(map, 0.02); // 2% < the 2,000-cell plateau, so only the plateau is gold
    const lit = { x: 0.5, y: 0.5, on: 1 };
    const base = s(0.5, 0.5, 0, dark, 0.75);
    expect(s(0.5, 0.5, 0, lit, 0.75)).toBeCloseTo(base + 0.16);
    expect(s(0.05, 0.05, 0, lit, 0.75)).toBeLessThan(base + 0.02);
    const gold = s(0.999, 0.999, 0, dark, 0.75);
    expect(gold).toBeGreaterThanOrEqual(0.82);
    expect(s(0.999, 0.999, 0, { x: 0.999, y: 0.999, on: 1 }, 0.75)).toBe(gold);
  });
});

describe('coverLight', () => {
  it('gives the tones a cover scene reads, one number per byte of the map', () => {
    const L = coverLight(ramp, 0.05);
    expect(L.length).toBe(N);
    expect(Array.from(L)).toEqual(sample(lightMapScene(ramp, 0.05)));
  });
});

describe('wideCover', () => {
  const at = (top: number, y: number, map = ramp) => wideCover(map, 0)(top)(0.5, y, 0, dark, 3.2);

  it('shows a band as wide as the cover: its top at 0, its bottom at 1', () => {
    expect(bandShare(3.2)).toBeCloseTo(0.234, 3);
    expect(at(0, 0)).toBeLessThan(0.01);
    expect(at(1, 0)).toBeGreaterThan(at(0, 0) + 0.3);
  });
  it('dissolves into the night at its foot', () => {
    const grey = new Uint8Array(N).fill(120);
    expect(at(0.5, 0.2, grey)).toBeGreaterThan(0.2);
    expect(at(0.5, 0.7, grey)).toBeLessThan(at(0.5, 0.2, grey));
    expect(at(0.5, 0.95, grey)).toBe(0);
  });
});
