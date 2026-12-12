import type { PageText } from '../pageText';
import { g2, rnd, smooth } from './math';
import type { Scene } from './types';

/** The pages never reach gold on their own: only the gold mask does. */
const CAP = 0.49;
/** Where the gold line starts and ends across the spread (u), as it writes itself in. */
const GOLD_FROM = 0.14;
const GOLD_SPAN = 0.72;

/**
 * Sixty small round stars in the top half of the sky, twinkling slowly, the left half
 * dimmer. They peak at 0.44, so they stay out of the gold tone (the hero's one gold
 * thing is the written line). The shared `stars` scene is not used here: it assumes a
 * 4:3 box, and on this wide canvas its stars smear into horizontal blobs.
 */
function faintStars(x: number, y: number, t: number, a: number): number {
  let L = 0;
  for (let i = 0; i < 60; i++) {
    const sx = rnd(i + 3);
    const sy = rnd(i + 71) * 0.5;
    const tw = (0.34 + 0.1 * Math.sin(t * (0.8 + rnd(i + 9)) + i)) * (sx < 0.5 ? 0.5 : 1);
    L = Math.max(L, tw * g2((x - sx) * a, y - sy, 0.00006));
  }
  return L;
}

interface PagePoint {
  L: number;
  u: number;
  r: number;
}

/**
 * The open book seen close: centred, 0.56 of the width to each side, its pages rising
 * from below the canvas (origin y 1.1) so they run off the bottom. Returns the paper's
 * brightness and the point in page space (u across the spread, r down from the page
 * top), or null above the pages.
 */
function page(x: number, y: number): PagePoint | null {
  const u = (x - 0.5) / 0.56;
  const v = (y - 1.1) / 1.0;
  const k = Math.abs(u);
  if (k > 1) return null;
  const vt = -0.42 - 0.12 * Math.sin(Math.PI * k) + 0.05 * k;
  const vb = 0.42 - 0.05 * Math.sin(Math.PI * k);
  if (v < vt || v > vb) return null;
  const r = (v - vt) / (vb - vt);
  // Paper: a shadow at the gutter, the left page a little darker, a slight swell.
  let L = 0.42 - 0.26 * Math.exp((-u * u) / 0.004) - (u < 0 ? 0.05 : 0) + 0.05 * Math.sin(Math.PI * Math.min(1, k / 0.98));
  if (k > 0.965) L = (v * 260) % 1 < 0.5 ? 0.3 : 0.12; // the stacked page edges
  if (r < 0.012) L = 0.12; // the paper's top edge
  L *= 1 - 0.85 * smooth(0.86, 1, y); // fade into the shelf below
  return { L, u, r };
}

/**
 * The Library's opening image: a huge open book seen up close, filling the lower part
 * of a full-width canvas, with faint twinkling stars (never gold) in the sky above. `text` is the
 * writing on its pages (from `rasterizePageText`, or `NO_TEXT`): ink darkens the paper,
 * and the gold mask is the one gold thing, drawn above 1. At rest the gold line is
 * complete; while the Lantern is on it writes itself left to right, again and again.
 * The pages answer the pointer with a soft pool of light, capped below gold.
 */
export const codexPage =
  (text: PageText): Scene =>
  (x, y, t, light, a) => {
    const p = page(x, y);
    if (!p) {
      const star = faintStars(x, y, t, a);
      const glow = 0.16 * g2((x - 0.5) * 0.5, (y - 0.74) * 3, 0.04) + light.on * 0.06 * g2((x - light.x) * a, y - light.y, 0.05);
      return Math.max(star, glow);
    }
    let L = Math.min(CAP, p.L + light.on * 0.1 * g2((x - light.x) * a, y - light.y, 0.06));
    L *= 1 - 0.82 * text.ink(p.u, p.r);
    const g = text.gold(p.u, p.r);
    if (g > 0.45) {
      const write = light.on > 0.05 ? Math.min(1, (t * 0.3) % 1.7) : 1;
      L = p.u < GOLD_FROM + GOLD_SPAN * write ? 1.08 : L * (1 - 0.82 * g);
    }
    return L;
  };
