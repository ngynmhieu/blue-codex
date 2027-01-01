/**
 * The night behind the Library page: few stars at the far left, thicker to the right,
 * until they become the chosen game's cover. `makeNight` works out all that depends only
 * on the window, `nightScene` reads the covers onto it once, and each frame is then little
 * more than a look into arrays: it runs for some 230,000 cells, 30 times a second.
 */
import { BAYER8, cellNoise, COVER_H, COVER_W, nightStage, reducedMotion, smooth, type Scene } from '$lib/shared/dither';

/** An area in cells, `x1` and `y1` not included. */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** What never changes while the window and the quiet boxes stay. One entry per cell, unless noted. */
export interface Night {
  w: number;
  h: number;
  /** 0 no star, 1 its middle, 2 an arm, 3 the tip of a long arm. */
  star: Uint8Array;
  /** Where in its twinkle a star starts. */
  phase: Float32Array;
  /** How much of the cover shows, 0 left of it. */
  fade: Float64Array;
  /** Where the picture dissolves into stars: the brightness a cell needs to be lit. -1 where it is whole. */
  grain: Float64Array;
  /** 1 where the cover's gold may stay gold. */
  gilded: Uint8Array;
  /** The gloss's way across the picture: a part for the column and a part for the row. */
  glossX: Float64Array;
  glossY: Float64Array;
  /** The place in the cover of each column and each row, in cover pixels. */
  coverX: Float64Array;
  coverY: Float64Array;
}

/** The chosen cover and the one before it, as 240×320 brightnesses (`coverLight`). */
export interface Showing {
  now: Float64Array;
  before: Float64Array | null;
  /** When the change began, in the engine's seconds (`performance.now() / 1000`). */
  since: number;
}

/** A cover's brightness above this is gold; its lapis ends at 0.49. */
const GOLD = 0.6;
/** The brightest lapis. */
const LAPIS = 0.495;
/** Seconds in which one cover becomes the next. */
const CHANGE_S = 0.7;
/** How high its sine must stand for each kind of star cell to be lit: middles rarely go out, tips rarely show. */
const LIT_ABOVE = [Infinity, -0.85, 0.1, 0.6];
const ARMS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** The Bayer pattern in blocks of 2×2 cells. */
const coarse = (x: number, y: number) => BAYER8[(y >> 1) & 7][(x >> 1) & 7];

function scatterStars({ w, h, left }: ReturnType<typeof nightStage>, quiet: Box[]): Pick<Night, 'star' | 'phase'> {
  const star = new Uint8Array(w * h);
  const phase = new Float32Array(w * h);
  const put = (x: number, y: number, kind: number, p: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = y * w + x;
    if (star[i] && star[i] <= kind) return;
    star[i] = kind;
    phase[i] = p;
  };
  for (let x = 0; x < w; x++) {
    const near = Math.min(1, x / left);
    const share = 0.0009 + 0.022 * near ** 4;
    for (let y = 0; y < h; y++) {
      const i = y * w + x;
      if (cellNoise(i, 3) >= share) continue;
      const p = cellNoise(i, 4) * 6.283;
      const size = cellNoise(i, 5);
      put(x, y, 1, p);
      // The large ones, a cross each, stand mostly in the empty part.
      if (size >= 0.26 * (1 - 0.75 * near)) continue;
      for (const [dx, dy] of ARMS) {
        put(x + dx, y + dy, 2, p);
        if (size < 0.07) put(x + 2 * dx, y + 2 * dy, 3, p);
      }
    }
  }
  for (const box of quiet) {
    const x0 = Math.max(0, Math.floor(box.x0));
    const x1 = Math.min(w, Math.ceil(box.x1));
    for (let y = Math.max(0, Math.floor(box.y0)); y < Math.min(h, box.y1); y++) {
      if (x1 > x0) star.fill(0, y * w + x0, y * w + x1);
    }
  }
  return { star, phase };
}

/** Lays out the night for a window. No star stands in a `quiet` box; the picture goes through it. */
export function makeNight(stage: ReturnType<typeof nightStage>, quiet: Box[]): Night {
  const { w, h, left } = stage;
  const scale = (h / COVER_H) * 1.32;
  const fade = new Float64Array(w * h);
  const grain = new Float64Array(w * h);
  const gilded = new Uint8Array(w * h);
  const across = Float64Array.from({ length: w }, (_, x) => (x - left) / (w - left));
  for (let y = 0; y < h; y++) {
    // The foot of the picture is darker, least at the right.
    const foot = 0.75 * smooth(0.86, 1, y / h);
    for (let x = left; x < w; x++) {
      const i = y * w + x;
      const u = across[x];
      fade[i] = smooth(0, 0.42, u) * (1 - foot * (1 - smooth(0.5, 0.9, u)));
      const whole = cellNoise(i, 1) <= smooth(0, 0.3, u);
      grain[i] = whole ? -1 : cellNoise(i, 2);
      gilded[i] = whole && smooth(0.35, 0.95, fade[i]) > coarse(x, y) ? 1 : 0;
    }
  }
  return {
    w,
    h,
    ...scatterStars(stage, quiet),
    fade,
    grain,
    gilded,
    glossX: across,
    glossY: Float64Array.from({ length: h }, (_, y) => (y / h) * 0.3),
    coverX: Float64Array.from({ length: w }, (_, x) => (x - (w - COVER_W * scale)) / scale),
    coverY: Float64Array.from({ length: h }, (_, y) => (y + 0.05 * h) / scale),
  };
}

/** Reads a cover smoothly onto the night's cells: above `GOLD` where it is gold, else its faded lapis. */
function lay(night: Night, cover: Float64Array): Float64Array {
  const { w, h, fade, gilded, coverX, coverY } = night;
  const out = new Float64Array(w * h);
  for (let y = 0; y < h; y++) {
    const cy = Math.min(COVER_H - 1.01, Math.max(0, coverY[y]));
    const b = Math.floor(cy);
    const v = cy - b;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (fade[i] <= 0) continue;
      const cx = Math.min(COVER_W - 1.01, Math.max(0, coverX[x]));
      const a = Math.floor(cx);
      const u = cx - a;
      const j = b * COVER_W + a;
      const L =
        (cover[j] * (1 - u) + cover[j + 1] * u) * (1 - v) +
        (cover[j + COVER_W] * (1 - u) + cover[j + COVER_W + 1] * u) * v;
      if (L <= GOLD) out[i] = L * fade[i];
      else out[i] = gilded[i] ? L : 0.49 * fade[i];
    }
  }
  return out;
}

/** The night as a scene, with the picture in `showing`, or with stars alone. */
export function nightScene(night: Night, showing: Showing | null): Scene {
  const { w, h, star, phase, grain, glossX, glossY } = night;
  const now = showing && lay(night, showing.now);
  const before = showing?.before ? lay(night, showing.before) : null;

  // What is the same for a whole frame, worked out when its first cell is asked for.
  let frame = NaN;
  let clock = 0;
  let sweep = 0;
  let changed = 1;

  return (px, py, t) => {
    if (t !== frame) {
      frame = t;
      const still = reducedMotion();
      clock = still ? 1 : t / 1.5;
      // The gloss crosses the picture every 14 s, and is far away under reduced motion.
      sweep = still ? -12 : (((t / 9) % 1.6) - 0.3) * 1.3;
      changed = still || !before || !showing ? 1 : (t - showing.since) / CHANGE_S;
    }
    // From the place, not from a counter: the canvas may still have the size of a moment ago.
    const x = Math.floor(px * w);
    const y = Math.floor(py * h);
    const i = y * w + x;
    const g = grain[i];
    const k = star[i];
    if (k && (!now || g >= 0) && Math.sin(clock + phase[i]) > LIT_ABOVE[k]) return 0.5;
    if (!now) return 0;

    const L = changed >= 1 || !before || coarse(x, y) < changed ? now[i] : before[i];
    if (L === 0 || L > GOLD) return L;
    const d = glossX[x] + glossY[y] - sweep;
    // Beyond this the gloss adds less than a millionth.
    const lit = Math.min(LAPIS, d * d < 0.15 ? L * (1 + 0.22 * Math.exp((-d * d) / 0.012)) : L);
    if (g < 0) return lit;
    return 2 * lit > g ? 0.5 : 0;
  };
}

/** A scene on the 240×320 grid of a cover, at rest: the crest can stand where a game has no cover. */
export function sceneLight(scene: Scene): Float64Array {
  const light = { x: 0.5, y: 0.5, on: 0 };
  return Float64Array.from({ length: COVER_W * COVER_H }, (_, i) =>
    scene(((i % COVER_W) + 0.5) / COVER_W, (Math.floor(i / COVER_W) + 0.5) / COVER_H, 0, light, COVER_W / COVER_H),
  );
}
