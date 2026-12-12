import { g2, horizon, rnd, smooth } from './math';
import type { Scene } from './types';

/** Distance from (px, py) to the segment (ax, ay)–(bx, by). */
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy;
  const k = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / len2));
  return Math.hypot(px - ax - k * vx, py - ay - k * vy);
}

/** Faint background stars behind the cast. */
const FAINT = 40;

/** A line is solid out to LINE_CORE from its centre and fades out by LINE_EDGE. */
const LINE_CORE = 0.0015;
const LINE_EDGE = 0.004;

/** A star's halo: a small soft ring, σ² = HALO_S. Beyond STAR_R2 a star adds nothing visible. */
const HALO_S = 0.0008;
const STAR_R2 = 0.003;
const STAR_DY = Math.sqrt(STAR_R2);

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
    L: i === selected || j === selected ? 0.38 : dim(i) || dim(j) ? 0.12 : 0.26,
    // Bounding box (in y and in x) for a cheap reject before the distance.
    x0: Math.min(points[i].x, points[j].x),
    x1: Math.max(points[i].x, points[j].x),
    y0: Math.min(points[i].y, points[j].y) - LINE_EDGE,
    y1: Math.max(points[i].y, points[j].y) + LINE_EDGE,
  }));
  const stars = points.map((p, i) => ({ ...p, i, sel: i === selected, dim: dim(i) }));
  const faint = Array.from({ length: FAINT }, (_, i) => ({ x: rnd(i + 300), y: rnd(i + 400), s: 0.4 + rnd(i + 500) }));

  return (x, y, t, _light, a) => {
    let L = horizon(y);
    for (let i = 0; i < FAINT; i++) {
      const f = faint[i];
      if (Math.abs(y - f.y) > 0.02) continue;
      L = Math.max(L, (0.3 + 0.12 * Math.sin(t * f.s + i)) * g2((x - f.x) * a, y - f.y, 0.00004));
    }
    for (const l of lines) {
      if (y < l.y0 || y > l.y1 || (x - l.x1) * a > LINE_EDGE || (l.x0 - x) * a > LINE_EDGE) continue;
      const d = segDist(x * a, y, l.a.x * a, l.a.y, l.b.x * a, l.b.y);
      if (d < LINE_EDGE) L = Math.max(L, l.L * (1 - smooth(LINE_CORE, LINE_EDGE, d)));
    }
    for (const s of stars) {
      if (Math.abs(y - s.y) > STAR_DY) continue;
      const d2 = ((x - s.x) * a) ** 2 + (y - s.y) ** 2;
      if (d2 > STAR_R2) continue;
      const core = s.sel ? 1.1 : s.dim ? 0.22 : 0.44 + 0.06 * Math.sin(t * 0.8 + s.i);
      const halo = s.sel ? 0.2 : s.dim ? 0.05 : 0.12;
      L = Math.max(L, core * Math.exp(-d2 / 0.0004), halo * Math.exp(-d2 / HALO_S));
    }
    return L;
  };
}
