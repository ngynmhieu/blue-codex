import { g2, rnd } from './math';
import type { Scene } from './types';

/** Distance from (px, py) to the segment (ax, ay)–(bx, by). */
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy;
  const k = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / len2));
  return Math.hypot(px - ax - k * vx, py - ay - k * vy);
}

/** 0 below `a`, 1 above `b`, smooth between. */
const smooth = (a: number, b: number, v: number): number => {
  const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** Faint background stars behind the cast. */
const FAINT = 40;

/**
 * The Cast sky (Brief page): the characters as stars at `points` (0..1), joined by lines
 * for `links`. Every star stays in the lapis tone and twinkles slowly; only the
 * `selected` star reaches gold, and its lines are brighter. When `matches` is set (Find),
 * stars outside it and lines that touch them are dimmed.
 */
export function skyScene(
  points: { x: number; y: number }[],
  links: [number, number][],
  selected: number | null,
  matches: Set<number> | null,
): Scene {
  const dim = (i: number) => matches !== null && !matches.has(i);
  const lines = links.map(([i, j]) => ({
    a: points[i],
    b: points[j],
    L: i === selected || j === selected ? 0.5 : dim(i) || dim(j) ? 0.12 : 0.26,
    // Bounding box (in y and in x) for a cheap reject before the distance.
    x0: Math.min(points[i].x, points[j].x),
    x1: Math.max(points[i].x, points[j].x),
    y0: Math.min(points[i].y, points[j].y) - 0.01,
    y1: Math.max(points[i].y, points[j].y) + 0.01,
  }));
  const stars = points.map((p, i) => ({ ...p, i, sel: i === selected, dim: dim(i) }));
  const faint = Array.from({ length: FAINT }, (_, i) => ({ x: rnd(i + 300), y: rnd(i + 400), s: 0.4 + rnd(i + 500) }));

  return (x, y, t, _light, a) => {
    let L = 0.05 + 0.08 * (1 - y);
    for (let i = 0; i < FAINT; i++) {
      const f = faint[i];
      if (Math.abs(y - f.y) > 0.02) continue;
      L = Math.max(L, (0.3 + 0.12 * Math.sin(t * f.s + i)) * g2((x - f.x) * a, y - f.y, 0.00004));
    }
    for (const l of lines) {
      if (y < l.y0 || y > l.y1 || (x - l.x1) * a > 0.01 || (l.x0 - x) * a > 0.01) continue;
      const d = segDist(x * a, y, l.a.x * a, l.a.y, l.b.x * a, l.b.y);
      if (d < 0.01) L = Math.max(L, l.L * (1 - smooth(0.003, 0.008, d)));
    }
    for (const s of stars) {
      if (Math.abs(y - s.y) > 0.15) continue;
      const d2 = ((x - s.x) * a) ** 2 + (y - s.y) ** 2;
      if (d2 > 0.02) continue;
      const core = s.sel ? 1.1 : s.dim ? 0.22 : 0.44 + 0.06 * Math.sin(t * 0.8 + s.i);
      const halo = s.sel ? 0.5 : s.dim ? 0.1 : 0.3;
      L = Math.max(L, core * Math.exp(-d2 / 0.0004), halo * Math.exp(-d2 / 0.004));
    }
    return L;
  };
}
