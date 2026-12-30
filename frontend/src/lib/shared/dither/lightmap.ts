import { COVER_H, COVER_W } from './convert';
import type { Light, Scene } from './scenes';
import { smooth } from './scenes/math';

/** Tone map bands: below the cut a cover stays in dark and lapis (≤ 0.49), above it is gold (≥ 0.82). */
const LOW = 0.49;
const GOLD = 0.82;

/**
 * The value at the (1 − gold) percentile of the map, in 0..1: positions at or above it
 * turn gold. gold 0 gives a cut above every value. Ties at the cut are included, so a
 * big plateau at the top (often 255 after auto levels and contrast) turns gold whole,
 * even when it is far more than the gold share: a large white background can turn
 * gold, and the Gold slider is the way to lower it. The cut is never below one step
 * above black, nor at the map's darkest value, so pure black never turns gold and a
 * flat map (the mid tone `toLightMap` gives a flat picture) gets no gold at all.
 */
function goldCut(map: Uint8Array, gold: number): number {
  if (gold <= 0) return Infinity;
  const hist = new Uint32Array(256);
  for (let i = 0; i < map.length; i++) hist[map[i]]++;
  const k = Math.min(map.length - 1, Math.floor(map.length * (1 - gold)));
  let darkest = 0;
  while (darkest < 255 && hist[darkest] === 0) darkest++;
  let below = 0;
  let v = 255;
  for (let b = 0; b < 256; b++) {
    if (below + hist[b] > k) {
      v = b;
      break;
    }
    below += hist[b];
  }
  v = Math.max(1, darkest + 1, v);
  return v > 255 ? Infinity : v / 255;
}

/**
 * A cover's tones as numbers, one per byte of its light map:
 * `v < cut ? 0.49·v : 0.82 + 0.2·min(1, (v − cut) / (1 − cut))`, `cut` from `goldCut`.
 */
export function coverLight(map: Uint8Array, gold: number): Float64Array {
  const cut = goldCut(map, gold);
  const span = Math.max(0.01, 1 - cut);
  return Float64Array.from(map, (byte) => {
    const v = byte / 255;
    return v < cut ? LOW * v : GOLD + 0.2 * Math.min(1, (v - cut) / span);
  });
}

/** The Lantern on a cover: it lifts the dark and lapis parts and never touches the gold. */
function lit(L: number, x: number, y: number, light: Light, aspect: number): number {
  if (L >= GOLD || light.on <= 0.002) return L;
  const dx = (x - light.x) * aspect;
  const dy = y - light.y;
  return L + 0.16 * light.on * Math.exp(-(dx * dx + dy * dy) / 0.03);
}

const inside = (v: number, size: number) => Math.min(size - 1, Math.max(0, Math.floor(v)));

/** A cover's light map (240×320 bytes) as a Scene, read with nearest sampling. */
export function lightMapScene(map: Uint8Array, gold: number): Scene {
  const L = coverLight(map, gold);
  return (x, y, _t, light, aspect) =>
    lit(L[inside(y * COVER_H, COVER_H) * COVER_W + inside(x * COVER_W, COVER_W)], x, y, light, aspect);
}

/** How much of a cover's height a band as wide as the cover shows. */
export const bandShare = (aspect: number): number => Math.min(1, COVER_W / COVER_H / aspect);

/** A wide picture dissolves into the night from here to here. */
export const intoNight = (y: number): number => 1 - smooth(0.5, 0.92, y);

/**
 * The same cover across a whole window: a band as wide as the cover, smoothed because
 * it is much enlarged, dissolving into the night at its foot. `top` (0..1) says which
 * band: 0 is the top of the cover, 1 the bottom. The map is worked out once, so moving
 * the band is cheap.
 */
export function wideCover(map: Uint8Array, gold: number): (top: number) => Scene {
  const L = coverLight(map, gold);
  const at = (x: number, y: number) => L[inside(y, COVER_H) * COVER_W + inside(x, COVER_W)];
  return (top) => (x, y, _t, light, aspect) => {
    const dark = intoNight(y);
    if (dark <= 0) return 0;
    const share = bandShare(aspect);
    const mx = x * COVER_W - 0.5;
    const my = (top * (1 - share) + y * share) * COVER_H - 0.5;
    const u = mx - Math.floor(mx);
    const v = my - Math.floor(my);
    const row = (r: number) => at(mx, r) * (1 - u) + at(mx + 1, r) * u;
    return lit(row(my) * (1 - v) + row(my + 1) * v, x, y, light, aspect) * dark;
  };
}
