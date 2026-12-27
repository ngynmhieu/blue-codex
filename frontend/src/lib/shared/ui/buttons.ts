/**
 * The small pictures that are buttons: a door (back), a gear, a speech bubble, a screen and a
 * console (Play), drawn in dither cells. `lit` goes from 0 (at rest) to 1 (pointed at): the door opens, the
 * gear turns, the bubble fills with text, the screen grows, the console comes together. DitherIcon.svelte draws and moves them.
 */
import { BAYER8, tone } from '$lib/shared/dither';

export const CELLS = { w: 22, h: 20 };

/** How bright a cell is (0 dark, 0.5 lapis, 1 gold); null where the picture is not. */
export type Picture = (x: number, y: number, lit: number) => number | null;

const mix = (from: number, to: number, k: number) => from + (to - from) * k;
const MIDDLE = { x: 11, y: 10 };

/** Inside an arch `half` cells to each side whose top is at `top`. */
function inArch(x: number, y: number, half: number, top: number) {
  const dx = x + 0.5 - MIDDLE.x;
  if (y < top + half) return Math.hypot(dx, y + 0.5 - top - half) < half;
  return y < 18 && Math.abs(dx) < half;
}

/** A plank door in an arch; gold light falls through it onto the step. */
export const door: Picture = (x, y, lit) => {
  const dx = Math.abs(x + 0.5 - MIDDLE.x);
  if (y >= 18) return dx >= mix(8, 10, lit) ? null : dx < lit * 8 ? 0.35 + 0.5 * lit : 0.34;
  if (!inArch(x, y, 7, 1)) return null;
  if (!inArch(x, y, 5, 3)) return 0.5;
  const edge = mix(16, 8.2, lit);
  if (x >= edge) return 0.72 + 0.28 * lit;
  const handle = Math.floor(edge) - 3;
  if (lit < 0.75 && (x === handle || x === handle + 1) && (y === 10 || y === 11)) return 1;
  const plank = x === 9 || (x === 12 && (y < 9 || y > 12));
  if (lit < 0.5 ? plank : x >= edge - 1) return 0.5;
  return mix(0.06, 0.3, lit);
};

const TOOTH = Math.PI / 3;

/** Six teeth and a hole; it turns by two teeth. */
export const gear: Picture = (x, y, lit) => {
  const dx = x + 0.5 - MIDDLE.x;
  const dy = y + 0.5 - MIDDLE.y;
  const away = Math.hypot(dx, dy);
  if (away < 3.2) return 0;
  // The angle from the middle of the nearest tooth; one tooth points up.
  const angle = Math.atan2(dy, dx) + TOOTH / 2 + lit * TOOTH * 2;
  const off = angle - Math.round(angle / TOOTH) * TOOTH;
  const tooth = away * Math.cos(off) < 8.9 && Math.abs(away * Math.sin(off)) < 2.05;
  return away < 7 || tooth ? mix(0.5, 1, lit) : null;
};

/** A speech bubble with two rows of text; they are typed to the end. */
export const speech: Picture = (x, y, lit) => {
  const dx = Math.abs(x + 0.5 - MIDDLE.x);
  const dy = Math.abs(y + 0.5 - 8);
  const corner = Math.hypot(Math.max(0, dx - 6), Math.max(0, dy - 3)) > 3;
  const tail = y >= 14 && y < 18 && x >= 5 && x < 11 - (y - 14);
  if (tail) return mix(0.5, 1, lit);
  if (dx >= 9 || dy >= 6 || corner) return null;
  const row = y === 5 || y === 6 ? mix(13, 17, lit) : y === 9 || y === 10 ? mix(10, 14, lit) : 0;
  return x >= 5 && x < row ? 0 : mix(0.5, 1, lit);
};

/** A plain screen that grows; in full screen it is large and shrinks. */
export const screen = (full: boolean): Picture => (x, y, lit) => {
  const size = full ? 1 - lit : lit;
  const half = { w: Math.round(mix(6, 10, size)), h: Math.round(mix(4, 7, size)) };
  const dx = x < MIDDLE.x ? MIDDLE.x - 1 - x : x - MIDDLE.x;
  const dy = y < MIDDLE.y ? MIDDLE.y - 1 - y : y - MIDDLE.y;
  if (dx >= half.w || dy >= half.h) return null;
  return dx >= half.w - 2 || dy >= half.h - 2 ? 0.5 : lit;
};

export const CONSOLE = { w: 30, h: 14 };

/** A gold handheld console: the two controllers click onto it and its screen lights up. */
export const console: Picture = (x, y, lit) => {
  const dx = Math.abs(x + 0.5 - 15);
  const dy = Math.abs(y + 0.5 - 7);
  if (dx < 8) {
    if (dx >= 6 || dy >= 5) return 1;
    const arrow = x >= 13 && x + 0.5 - 13 < 4.5 - dy;
    return arrow ? 1 : 0.5 * lit;
  }
  const out = dx - 8 - Math.round(2 * (1 - lit));
  // The outer corners are round.
  if (out < 0 || out >= 5 || (out > 2 && dy > 4 && Math.hypot(out - 2, dy - 4) > 3)) return null;
  // A stick on each controller: high on the left one, low on the right one.
  const stick = x < 15 ? y === 3 || y === 4 : y === 8 || y === 9;
  return stick && out > 1 && out < 4 ? 0 : 1;
};

/**
 * The tone of every cell: 0 dark, 1 lapis, 2 gold, −1 nothing. A dark `edge` keeps the
 * picture clear of a bright scene.
 */
export function cells(picture: Picture, lit: number, { w, h } = CELLS, edge = true): Int8Array {
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? null : picture(x, y, lit));
  const tones = new Int8Array(w * h).fill(-1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const bright = at(x, y);
      if (bright !== null) tones[y * w + x] = tone(bright, BAYER8[y & 7][x & 7]);
      else if (edge && [-1, 0, 1].some((a) => [-1, 0, 1].some((b) => at(x + a, y + b) !== null))) tones[y * w + x] = 0;
    }
  }
  return tones;
}
