import { g2, rnd } from './math';
import type { Scene } from './types';

/** Half the width of the open book, in 0..1 units of x. */
const HALF = 0.29;

/** Top and bottom edge of the pages at horizontal offset k (0 at the gutter, 1 at the edge). */
function pageEdges(k: number): [number, number] {
  return [0.3 - 0.07 * Math.sin(Math.PI * k) + 0.02 * k, 0.86 - 0.03 * Math.sin(Math.PI * k)];
}

/** The brand diamond's distance measure: below 1 is inside. */
const diamond = (x: number, y: number, a: number): number =>
  (Math.abs(x - 0.5) * a) / 0.035 + Math.abs(y - 0.15) / 0.07;

/** True when (x, y) is on the pages or the diamond, i.e. not background. */
function onBook(x: number, y: number, a: number): boolean {
  const dx = Math.abs(x - 0.5);
  if (dx < HALF) {
    const [top, bot] = pageEdges(dx / HALF);
    if (y > top && y < bot) return true;
  }
  if (diamond(x, y, a) < 1) return true;
  return Math.abs(y - 0.15) < 0.006 && Math.abs(x - 0.5) * a < 0.09 && Math.abs(x - 0.5) * a > 0.05;
}

/**
 * The hero: an open codex under fanning light rays. The gloss line on the right page
 * is gold and the brand diamond sits above. The glow follows the light. The gloss line
 * is drawn complete at rest (the hero is not animated, so a time-driven write would
 * freeze half-written); while the lantern is on, it rewrites itself, blended in by
 * `light.on`, so it returns smoothly to complete as the light eases out.
 */
export const book: Scene = (x, y, t, light, a) => {
  const gx = 0.5 + (light.x - 0.5) * 0.6;
  const gy = 0.45 + (light.y - 0.5) * 0.4;
  const write = 1 - light.on * (1 - Math.min(1, (t * 0.35) % 1.6));
  let L = 0.1 + 0.3 * g2((x - gx) * a, y - gy, 0.12);
  const ang = Math.atan2((x - 0.5) * a, 0.98 - y);
  L += 0.07 * Math.pow(0.5 + 0.5 * Math.cos(ang * 46 + t * 0.15), 10) * (y < 0.85 ? 1 : 0);
  const dx = Math.abs(x - 0.5);
  if (dx < HALF) {
    const k = dx / HALF;
    const [top, bot] = pageEdges(k);
    if (y > top && y < bot) {
      L = 0.62 - 0.25 * g2((x - 0.5) * a * 6, 0, 0.05) + 0.14 * g2((x - gx) * a, y - gy, 0.08) - (x < 0.5 ? 0.06 : 0);
      const r = (y - top) / (bot - top);
      const row = r * 13;
      const inRow = row % 1 < 0.38 && r > 0.1 && r < 0.92;
      const marg = k > 0.12 && k < 0.9;
      if (inRow && marg) {
        const line = Math.floor(row);
        const right = x > 0.5;
        const len = 0.55 + 0.4 * rnd(line * 3 + (right ? 7 : 1));
        if (k < 0.12 + 0.78 * len) {
          L =
            right && line === 6
              ? k < 0.12 + 0.78 * len * write
                ? 1.08
                : L * 0.42
              : L * 0.42;
        }
      }
    }
  }
  const d = diamond(x, y, a);
  if (d < 1) L = 1.08;
  else if (Math.abs(y - 0.15) < 0.006 && Math.abs(x - 0.5) * a < 0.09 && Math.abs(x - 0.5) * a > 0.05) L = 0.9;
  return L;
};

/** The book with every background pixel transparent (-1), for the Depth layer. */
export const bookCutout: Scene = (x, y, t, light, a) => (onBook(x, y, a) ? book(x, y, t, light, a) : -1);
