import { COVER_H, COVER_W } from './convert';
import type { Scene } from './scenes';

/** Tone map bands: below the cut a cover stays in dark and lapis (≤ 0.49), above it is gold (≥ 0.82). */
const LOW = 0.49;
const GOLD = 0.82;

/**
 * The value at the (1 − gold) percentile of the map, in 0..1: positions at or above it
 * turn gold. gold 0 gives a cut above every value. The cut is never below one step
 * above black, so pure black never turns gold even when it fills most of the map.
 */
function goldCut(map: Uint8Array, gold: number): number {
  if (gold <= 0) return Infinity;
  const hist = new Uint32Array(256);
  for (let i = 0; i < map.length; i++) hist[map[i]]++;
  const k = Math.min(map.length - 1, Math.floor(map.length * (1 - gold)));
  let seen = 0;
  let v = 255;
  for (let b = 0; b < 256; b++) {
    seen += hist[b];
    if (seen > k) {
      v = b;
      break;
    }
  }
  return Math.max(1, v) / 255;
}

/**
 * A cover's light map (240×320 bytes) as a Scene, read with nearest sampling.
 * Tone map: `L = v < cut ? 0.49·v : 0.82 + 0.2·min(1, (v − cut) / (1 − cut))`, with
 * `cut` from `goldCut`. The Lantern adds `0.16·light.on·exp(−d²/0.03)` where L < 0.82
 * (d measured with the aspect, so the light stays round), so it lifts the dark and
 * lapis parts and never touches the gold.
 */
export function lightMapScene(map: Uint8Array, gold: number): Scene {
  const cut = goldCut(map, gold);
  const span = Math.max(0.01, 1 - cut);
  const L = new Float64Array(map.length);
  for (let i = 0; i < map.length; i++) {
    const v = map[i] / 255;
    L[i] = v < cut ? LOW * v : GOLD + 0.2 * Math.min(1, (v - cut) / span);
  }
  return (x, y, _t, light, aspect) => {
    const ix = Math.min(COVER_W - 1, Math.max(0, Math.floor(x * COVER_W)));
    const iy = Math.min(COVER_H - 1, Math.max(0, Math.floor(y * COVER_H)));
    const l = L[iy * COVER_W + ix];
    if (l >= GOLD || light.on <= 0.002) return l;
    const dx = (x - light.x) * aspect;
    const dy = y - light.y;
    return l + 0.16 * light.on * Math.exp(-(dx * dx + dy * dy) / 0.03);
  };
}
