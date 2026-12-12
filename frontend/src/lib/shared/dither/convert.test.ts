import { afterEach, describe, expect, it, vi } from 'vitest';
import { COVER_H, COVER_W, DEFAULT_COVER, coverCellPx, cropBox, cropTo, toLightMap } from './convert';
import { lightMapScene } from './lightmap';

const N = COVER_W * COVER_H;

/** A 240×320 RGBA image whose pixel colour comes from `f(x, y)` (one grey value). */
const image = (f: (x: number, y: number) => number): Uint8ClampedArray => {
  const d = new Uint8ClampedArray(N * 4);
  for (let y = 0; y < COVER_H; y++)
    for (let x = 0; x < COVER_W; x++) {
      const o = (y * COVER_W + x) * 4;
      d[o] = d[o + 1] = d[o + 2] = f(x, y);
      d[o + 3] = 255;
    }
  return d;
};
const mean = (m: Uint8Array) => m.reduce((a, b) => a + b, 0) / m.length;

describe('DEFAULT_COVER', () => {
  it('holds the default settings', () => {
    expect(DEFAULT_COVER).toEqual({ version: 1, pixel: 'fine', gold: 0.05, brightness: 0, contrast: 1.2, detail: 0.6 });
  });

  it('fine is 3 screen px per cell, bold is 4', () => {
    expect(coverCellPx('fine')).toBe(3);
    expect(coverCellPx('bold')).toBe(4);
  });
});

describe('toLightMap', () => {
  it('turns a flat grey image into 76,800 equal bytes, no NaN', () => {
    const m = toLightMap(image(() => 128), DEFAULT_COVER);
    expect(m).toBeInstanceOf(Uint8Array);
    expect(m.length).toBe(76_800);
    expect(m.every((v) => v === m[0])).toBe(true);
    expect(Number.isNaN(m[0])).toBe(false);
  });

  it('keeps a left-black, right-white image dark on the left and bright on the right', () => {
    const m = toLightMap(image((x) => (x < COVER_W / 2 ? 0 : 255)), DEFAULT_COVER);
    for (let y = 0; y < COVER_H; y++)
      for (let x = 0; x < COVER_W; x++) {
        const v = m[y * COVER_W + x];
        if (x < COVER_W / 2) expect(v).toBeLessThan(64);
        else expect(v).toBeGreaterThan(192);
      }
  });

  it('brightness raises the mean', () => {
    const src = image((x, y) => (x * 3 + y) % 256);
    const base = mean(toLightMap(src, DEFAULT_COVER));
    const brighter = mean(toLightMap(src, { ...DEFAULT_COVER, brightness: 0.2 }));
    expect(brighter).toBeGreaterThan(base + 10);
  });

  it('turns a flat picture into a mid tone, not black (and not gold when drawn)', () => {
    const m = toLightMap(image(() => 200), DEFAULT_COVER);
    expect(m.every((v) => v === m[0])).toBe(true);
    expect(m[0]).toBeGreaterThan(64);
    expect(m[0]).toBeLessThan(192);
    const s = lightMapScene(m, 0.05);
    const L = s(0.5, 0.5, 0, { x: 0.5, y: 0.5, on: 0 }, 0.75);
    expect(L).toBeGreaterThan(0);
    expect(L).toBeLessThan(0.82);
  });

  it('a smooth gradient through the whole pipeline turns about 5% gold', () => {
    const m = toLightMap(image((x, y) => Math.round(((x + y) / (COVER_W + COVER_H - 2)) * 255)), DEFAULT_COVER);
    const s = lightMapScene(m, 0.05);
    let gold = 0;
    for (let y = 0; y < COVER_H; y++)
      for (let x = 0; x < COVER_W; x++) if (s((x + 0.5) / COVER_W, (y + 0.5) / COVER_H, 0, { x: 0, y: 0, on: 0 }, 0.75) >= 0.82) gold++;
    const share = gold / N;
    expect(share).toBeGreaterThan(0.035);
    expect(share).toBeLessThanOrEqual(0.075);
  });

  it('accepts a Uint8Array too', () => {
    expect(toLightMap(new Uint8Array(image(() => 40)), DEFAULT_COVER).length).toBe(N);
  });
});

describe('cropBox', () => {
  it('zoom 1 is the largest 3:4 box that fits, centred', () => {
    expect(cropBox(1000, 200, { cx: 0.5, cy: 0.5, zoom: 1 })).toEqual({ sx: 425, sy: 0, sw: 150, sh: 200 });
    expect(cropBox(300, 1000, { cx: 0.5, cy: 0.5, zoom: 1 })).toEqual({ sx: 0, sy: 300, sw: 300, sh: 400 });
  });

  it('zoom shrinks the box and the box stays inside the image', () => {
    expect(cropBox(600, 800, { cx: 0.5, cy: 0.5, zoom: 2 })).toEqual({ sx: 150, sy: 200, sw: 300, sh: 400 });
    expect(cropBox(1000, 200, { cx: 0, cy: 1, zoom: 1 })).toEqual({ sx: 0, sy: 0, sw: 150, sh: 200 });
    expect(cropBox(1000, 200, { cx: 1, cy: 0, zoom: 1 })).toEqual({ sx: 850, sy: 0, sw: 150, sh: 200 });
  });
});

describe('cropTo', () => {
  const original = HTMLCanvasElement.prototype.getContext;
  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = original;
  });

  it('always gives 240×320, drawing the crop box of the source', () => {
    const drawImage = vi.fn();
    HTMLCanvasElement.prototype.getContext = (() => ({
      drawImage,
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    })) as never;
    const src = {} as CanvasImageSource;
    const out = cropTo(src, 1000, 200, { cx: 0.5, cy: 0.5, zoom: 1 });
    expect(out.width).toBe(240);
    expect(out.height).toBe(320);
    expect(out.data.length).toBe(N * 4);
    expect(drawImage).toHaveBeenCalledWith(src, 425, 0, 150, 200, 0, 0, 240, 320);
  });
});
