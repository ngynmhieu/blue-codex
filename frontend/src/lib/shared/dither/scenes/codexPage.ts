import type { PageText } from '../pageText';
import { g2, rnd, smooth } from './math';
import type { Scene } from './types';

/** The pages never reach gold on their own: only the gold mask does. */
const CAP = 0.49;

/**
 * The widest canvas (width / height) the book is laid out for. Up to this aspect the
 * book spans 0.56 of the canvas width each side of the gutter; on a wider canvas it
 * keeps that size measured in heights (so it stays a book, not a flat band), centred,
 * with more sky at the sides. LibraryPage sizes the writing's mask for at most this
 * width too.
 */
export const BOOK_ASPECT = 2.88;

/** The faint stars: sixty fixed positions and twinkle rates, worked out once. */
const STAR_COUNT = 60;
const STAR_X = new Float64Array(STAR_COUNT);
const STAR_Y = new Float64Array(STAR_COUNT);
const STAR_RATE = new Float64Array(STAR_COUNT);
for (let i = 0; i < STAR_COUNT; i++) {
  STAR_X[i] = rnd(i + 3);
  STAR_Y[i] = rnd(i + 71) * 0.5;
  STAR_RATE[i] = 0.8 + rnd(i + 9);
}
/** Each star's twinkle at `twinkleT`: worked out once per frame, not once per cell. */
const twinkle = new Float64Array(STAR_COUNT);
let twinkleT = Number.NaN;
/** The star bump's spread (g2's s), and how far from a star a cell can still be lit. */
const STAR_S = 0.00006;
/** Past 0.02 in y the bump is below 0.0013 · 0.44, under the lowest Bayer threshold (≈0.004). */
const STAR_REACH_Y = 0.02;
const STAR_REACH_X = 0.03;
/** The lowest star sits at y 0.5; below this nothing of a star can show. */
const STARS_BOTTOM = 0.5 + 0.03;

/**
 * Sixty small round stars in the top half of the sky, twinkling slowly, the left half
 * dimmer. They peak at 0.44, so they stay out of the gold tone (the hero's one gold
 * thing is the written line). The shared `stars` scene is not used here: it assumes a
 * 4:3 box, and on this wide canvas its stars smear into horizontal blobs. This runs
 * for every sky cell of an animated full-width canvas each frame, so it skips cells
 * below the stars and stars too far from the cell (their light there is below what
 * the dither can show), and twinkles each star once per frame.
 */
function faintStars(x: number, y: number, t: number, a: number): number {
  if (y > STARS_BOTTOM) return 0;
  if (t !== twinkleT) {
    twinkleT = t;
    for (let i = 0; i < STAR_COUNT; i++)
      twinkle[i] = (0.34 + 0.1 * Math.sin(t * STAR_RATE[i] + i)) * (STAR_X[i] < 0.5 ? 0.5 : 1);
  }
  let L = 0;
  for (let i = 0; i < STAR_COUNT; i++) {
    const dy = y - STAR_Y[i];
    if (dy > STAR_REACH_Y || dy < -STAR_REACH_Y) continue;
    const dx = (x - STAR_X[i]) * a;
    if (dx > STAR_REACH_X || dx < -STAR_REACH_X) continue;
    L = Math.max(L, twinkle[i] * Math.exp(-(dx * dx + dy * dy) / STAR_S));
  }
  return L;
}

/** The last page point found by `page`, in page space (no object per cell). */
let pageU = 0;
let pageR = 0;

/**
 * The open book seen close: centred, 0.56 of the width to each side (of
 * BOOK_ASPECT·height on a wider canvas), its pages rising from below the canvas
 * (origin y 1.1) so they run off the bottom. Returns the paper's brightness and sets
 * `pageU`, `pageR` to the point in page space (u across the spread, r down from the
 * page top), or returns -1 off the pages.
 */
function page(x: number, y: number, a: number): number {
  const s = Math.max(1, a / BOOK_ASPECT);
  const u = ((x - 0.5) * s) / 0.56;
  const v = (y - 1.1) / 1.0;
  const k = Math.abs(u);
  if (k > 1) return -1;
  const vt = -0.42 - 0.12 * Math.sin(Math.PI * k) + 0.05 * k;
  const vb = 0.42 - 0.05 * Math.sin(Math.PI * k);
  if (v < vt || v > vb) return -1;
  const r = (v - vt) / (vb - vt);
  // Paper: a shadow at the gutter, the left page a little darker, a slight swell.
  let L = 0.42 - 0.26 * Math.exp((-u * u) / 0.004) - (u < 0 ? 0.05 : 0) + 0.05 * Math.sin(Math.PI * Math.min(1, k / 0.98));
  if (k > 0.965) L = (v * 260) % 1 < 0.5 ? 0.3 : 0.12; // the stacked page edges
  if (r < 0.012) L = 0.12; // the paper's top edge
  L *= 1 - 0.85 * smooth(0.93, 1, y); // fade into the shelf below, under the last row
  pageU = u;
  pageR = r;
  return L;
}

/**
 * The Library's opening image: a huge open book seen up close, filling the lower part
 * of a full-width canvas, with faint twinkling stars (never gold) in the sky above. `text` is the
 * writing on its pages (from `rasterizePageText`, or `NO_TEXT`): ink darkens the paper,
 * and the gold mask is the one gold thing, drawn above 1. At rest the gold line is
 * complete; while the Lantern is on it writes itself left to right across
 * `text.goldSpan`, again and again. The pages answer the pointer with a soft pool of
 * light, capped below gold.
 */
export const codexPage =
  (text: PageText): Scene =>
  (x, y, t, light, a) => {
    const paper = page(x, y, a);
    if (paper < 0) {
      const star = faintStars(x, y, t, a);
      const s = Math.max(1, a / BOOK_ASPECT);
      const glow = 0.16 * g2((x - 0.5) * 0.5 * s, (y - 0.74) * 3, 0.04) + light.on * 0.06 * g2((x - light.x) * a, y - light.y, 0.05);
      return Math.max(star, glow);
    }
    const u = pageU;
    const r = pageR;
    let L = Math.min(CAP, paper + light.on * 0.1 * g2((x - light.x) * a, y - light.y, 0.06));
    L *= 1 - 0.82 * text.ink(u, r);
    const g = text.gold(u, r);
    if (g > 0.45) {
      const write = light.on > 0.05 ? Math.min(1, (t * 0.3) % 1.7) : 1;
      const [from, to] = text.goldSpan;
      L = u < from + (to - from) * write ? 1.08 : L * (1 - 0.82 * g);
    }
    return L;
  };
