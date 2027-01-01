import { afterEach, describe, expect, test, vi } from 'vitest';
import { BAYER8, coverLight, nightStage, type Scene } from '$lib/shared/dither';
import { makeNight, nightScene, sceneLight, type Showing } from './night';

const stage = nightStage(960, 556, 1);
const { w, h, left } = stage;
const off = { x: 0.5, y: 0.5, on: 0 };

/** An invented cover: a bright disc on a grey ground. */
function disc(cx: number, cy: number): Float64Array {
  const map = new Uint8Array(240 * 320);
  for (let y = 0; y < 320; y++)
    for (let x = 0; x < 240; x++) map[y * 240 + x] = Math.hypot(x - cx, y - cy) < 60 ? 255 : 110;
  return coverLight(map, 0.1);
}
const now = disc(150, 120);
const before = disc(90, 180);
const steady: Showing = { now, before: null, since: 0 };

/** Every cell of a frame, asked for the way DitherCanvas does. */
function frame(scene: Scene, t: number): Float64Array {
  const cells = new Float64Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) cells[y * w + x] = scene((x + 0.5) / w, (y + 0.5) / h, t, off, w / h);
  return cells;
}

/** How many cells between two columns pass `test`. */
function count(cells: Float64Array, x0: number, x1: number, test: (L: number) => boolean): number {
  let n = 0;
  cells.forEach((L, i) => {
    if (i % w >= x0 && i % w < x1 && test(L)) n++;
  });
  return n;
}

const night = makeNight(stage, []);

afterEach(() => vi.unstubAllGlobals());

describe('the stars', () => {
  test('stand thicker to the right, also without a picture', () => {
    const cells = frame(nightScene(night, null), 5);
    const lit = (x0: number, x1: number) => count(cells, x0, x1, (L) => L > 0);
    expect(lit(0, w / 3)).toBeGreaterThan(0);
    expect(lit(0, w / 3)).toBeLessThan(lit(w / 3, (2 * w) / 3));
    expect(cells.every((L) => L === 0 || L === 0.5)).toBe(true);
  });

  test('twinkle', () => {
    const scene = nightScene(night, null);
    expect(frame(scene, 5)).not.toEqual(frame(scene, 7));
  });

  test('none stands in a quiet box, and the picture in it stays', () => {
    // Two boxes: one in the open sky, one over the picture's dissolving edge that also leaves the grid.
    const boxes = [
      { x0: 20.4, y0: 30, x1: 150, y1: 120 },
      { x0: left - 20, y0: 100, x1: left + 90, y1: h + 9 },
    ];
    const inBox = (i: number) =>
      boxes.some((b) => i % w >= Math.floor(b.x0) && i % w < b.x1 && Math.floor(i / w) >= b.y0 && Math.floor(i / w) < b.y1);
    const quiet = makeNight(stage, boxes);
    const open = frame(nightScene(night, null), 5);
    const bare = frame(nightScene(quiet, null), 5);
    expect(open.some((L, i) => inBox(i) && L > 0)).toBe(true);
    expect(bare.some((L, i) => inBox(i) && L > 0)).toBe(false);

    // With the picture, only cells that held a star may differ.
    const a = frame(nightScene(night, steady), 5);
    const b = frame(nightScene(quiet, steady), 5);
    expect(a.every((L, i) => L === b[i] || (inBox(i) && open[i] > 0))).toBe(true);
    expect(b.some((L, i) => inBox(i) && L > 0)).toBe(true);
  });
});

describe('the picture', () => {
  test('has gold, but never left of its first cell', () => {
    const scene = nightScene(night, { now, before, since: 5 });
    for (const t of [5, 5.3, 6, 9]) {
      const cells = frame(scene, t);
      expect(count(cells, 0, left, (L) => L > 0.5)).toBe(0);
      expect(count(cells, left, w, (L) => L > 0.5)).toBeGreaterThan(0);
    }
  });

  test('changes through the dots in 0.7 s', () => {
    const since = 1234.567;
    const scene = nightScene(night, { now, before, since });
    const old = nightScene(night, { now: before, before: null, since });
    const next = nightScene(night, { now, before: null, since });
    expect(frame(scene, since)).toEqual(frame(old, since));
    const half = frame(scene, since + 0.35);
    expect(half).not.toEqual(frame(old, since + 0.35));
    expect(half).not.toEqual(frame(next, since + 0.35));
    expect(frame(scene, since + 0.7)).toEqual(frame(next, since + 0.7));
  });

  test('half way through, each block of 2×2 cells shows the old cover or the new one', () => {
    const since = 20;
    const t = since + 0.35;
    const half = frame(nightScene(night, { now, before, since }), t);
    const old = frame(nightScene(night, { now: before, before: null, since }), t);
    const next = frame(nightScene(night, { now, before: null, since }), t);
    const wrong: number[] = [];
    half.forEach((L, i) => {
      const turned = BAYER8[(Math.floor(i / w) >> 1) & 7][((i % w) >> 1) & 7] < (t - since) / 0.7;
      if (L !== (turned ? next : old)[i]) wrong.push(i);
    });
    expect(wrong).toEqual([]);
  });

  test('draws an earlier time again as it did the first time', () => {
    const since = 20;
    const showing = { now, before, since };
    const scene = nightScene(night, showing);
    frame(scene, since + 2);
    expect(frame(scene, since + 0.35)).toEqual(frame(nightScene(night, showing), since + 0.35));
    // Before the change began, the old cover is all there is.
    expect(frame(scene, since - 1)).toEqual(frame(nightScene(night, { now: before, before: null, since }), since - 1));
  });

  test('gives a number on a grid one cell wide', () => {
    const narrow = nightStage(2, 600, 1);
    expect(narrow.w).toBe(1);
    for (const showing of [null, { now, before, since: 5 }]) {
      const scene = nightScene(makeNight(narrow, []), showing);
      for (let y = 0; y < narrow.h; y++) {
        const L = scene(0.5, (y + 0.5) / narrow.h, 5.3, off, 1);
        expect(L >= 0 && L <= 0.5).toBe(true);
      }
    }
  });

  test('stands still under reduced motion, and changes at once', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const scene = nightScene(night, { now, before, since: 5 });
    expect(frame(scene, 5)).toEqual(frame(scene, 8));
    expect(frame(scene, 5)).toEqual(frame(nightScene(night, steady), 5));
  });

  test('gives a number at the edges of a canvas of any size', () => {
    for (const s of [nightStage(960, 556, 1), nightStage(1700, 600, 1), nightStage(700, 1200, 1.5)]) {
      const scene = nightScene(makeNight(s, []), { now, before, since: 5 });
      for (const x of [0, 0.9999]) for (const y of [0, 0.9999]) expect(scene(x, y, 5.3, off, 1)).toBeGreaterThanOrEqual(0);
    }
  });
});

test('sceneLight reads a scene on the grid of a cover', () => {
  const cells = sceneLight((x, y, t) => x + 10 * y + t);
  expect(cells).toHaveLength(240 * 320);
  expect(cells[0]).toBeCloseTo(0.5 / 240 + 5 / 320);
  expect(cells[2 * 240 + 7]).toBeCloseTo(7.5 / 240 + 25 / 320);
});
