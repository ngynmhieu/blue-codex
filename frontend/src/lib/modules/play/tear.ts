/**
 * The torn edge of a translated area: the dark around it, in cells, with the area torn
 * out of it. The roughness belongs to the place on the screen, not to the area, so the
 * edge does not jitter while the area is dragged. Mixing two roughnesses by an angle
 * makes the edge move, and it can stand still at any angle.
 */
import { cellNoise } from '$lib/shared/dither';
import type { Area } from './api';
import { LAYER } from './place';

/** One cell, on the layer. */
export const CELL = 2;
const W = LAYER.width / CELL;
/** How far outside the area the edge runs on average, in cells. */
const OUTSIDE = 2;
/** The edge is never further than this from there, in cells. */
const REACH = 6;
/** A little grain in the edge, so that it never looks cut. */
const GRAIN = 1.2;
/** The bumps of the edge: how wide and how deep they are, in cells. */
const BUMPS = [{ size: 9, deep: 6 }, { size: 3, deep: 3 }];

export interface Tear {
  w: number;
  h: number;
  /** Two roughnesses and the grain: how far the edge moves out at each cell. */
  one: Float32Array;
  two: Float32Array;
  grain: Float32Array;
}

/** Adds hills of random height, one every `size` cells, between -deep/2 and deep/2. */
function addBumps(field: Float32Array, h: number, size: number, deep: number, seed: number) {
  const across = Math.ceil(W / size) + 2;
  const hill = (n: number, m: number) => cellNoise(m * across + n, seed);
  for (let y = 0; y < h; y++) {
    const m = Math.floor(y / size);
    const v = y / size - m;
    const down = v * v * (3 - 2 * v);
    for (let x = 0; x < W; x++) {
      const n = Math.floor(x / size);
      const u = x / size - n;
      const right = u * u * (3 - 2 * u);
      const top = hill(n, m) * (1 - right) + hill(n + 1, m) * right;
      const foot = hill(n, m + 1) * (1 - right) + hill(n + 1, m + 1) * right;
      field[y * W + x] += (top * (1 - down) + foot * down - 0.5) * deep;
    }
  }
}

/** For a layer of this height. Takes some milliseconds, so once per height. */
export function makeTear(layerHeight: number): Tear {
  const h = Math.ceil(layerHeight / CELL);
  const rough = (seed: number) => {
    const field = new Float32Array(W * h);
    BUMPS.forEach(({ size, deep }, n) => addBumps(field, h, size, deep, seed + n));
    return field;
  };
  return { w: W, h, one: rough(20), two: rough(30), grain: Float32Array.from({ length: W * h }, (_, i) => (cellNoise(i, 40) - 0.5) * GRAIN) };
}

/** Makes the cells around the area opaque and the others clear, in RGBA `data`. No area: all opaque. */
export function drawTear({ w, h, one, two, grain }: Tear, data: Uint8ClampedArray, area: Area | null, angle: number) {
  const [a, b] = [Math.cos(angle), Math.sin(angle)];
  const [left, top, right, bottom] = area ? [area.left, area.top, area.right, area.bottom].map((v) => v / CELL) : [0, 0, 0, 0];
  for (let y = 0, i = 0; y < h; y++) {
    const dy = Math.max(top - y, y - bottom);
    for (let x = 0; x < w; x++, i++) {
      const dx = Math.max(left - x, x - right);
      // Below 0 inside the area.
      const away = (dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy)) - OUTSIDE;
      const dark = !area || away > REACH || (away > -REACH && away > one[i] * a + two[i] * b + grain[i]);
      data[i * 4 + 3] = dark ? 255 : 0;
    }
  }
}
