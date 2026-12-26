/**
 * The Cast sky's geometry: which characters are joined (forms of address), where each
 * star sits (a small force layout seeded by the names), and which star the arrow keys
 * move to. Pure functions; the drawing is `skyScene` in shared/dither/scenes/sky.ts.
 */
import type { Character } from '../api';

export interface Point {
  x: number;
  y: number;
}

export type Direction = 'left' | 'right' | 'up' | 'down';

/** Stars stay inside this margin, in 0..1 units of the sky box. */
const MIN = 0.08;
const MAX = 0.92;
/**
 * Force layout constants (spec 6.2 leaves them to the builder). Repulsion is divided by
 * the number of stars and the spring's rest length by its square root, so a small cast
 * spreads out and a cast of 25 still fits without piling on the edges.
 */
const ITERATIONS = 200;
const REPULSE = 0.004;
const SPRING = 0.08;
const REST = 0.5;
const GRAVITY = 0.05;
const MAX_STEP = 0.03;

/**
 * Pairs `[a, b]` (a < b, sorted, no duplicates) of characters joined by a form of
 * address: either one has an `addresses[].to` equal to the other's name or alias.
 * When several characters share a name or alias, it belongs to the first in name
 * order, so the same stars are joined whatever the order of `chars` (and the lines
 * drawn match the springs `layoutSky` used).
 */
export function skyLinks(chars: Character[]): [number, number][] {
  const owner = new Map<string, number>();
  for (const i of nameOrder(chars)) {
    for (const n of [chars[i].name, ...chars[i].aliases]) if (!owner.has(n)) owner.set(n, i);
  }
  const seen = new Set<string>();
  const out: [number, number][] = [];
  chars.forEach((c, i) => {
    for (const a of c.addresses) {
      const j = owner.get(a.to);
      if (j === undefined || j === i) continue;
      const pair: [number, number] = i < j ? [i, j] : [j, i];
      const key = `${pair[0]},${pair[1]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(pair);
    }
  });
  return out.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
}

/** FNV-1a hash of a string, as an unsigned 32-bit number. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Plain code-unit comparison (locale-free, so the same on every machine). */
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The indices of `chars` sorted by name (then by index for equal names). */
const nameOrder = (chars: Character[]) =>
  chars.map((_, i) => i).sort((a, b) => cmp(chars[a].name, chars[b].name) || a - b);

const clamp = (v: number) => Math.min(MAX, Math.max(MIN, v));

/** Half stretched to the margins, half evenly spaced: a crowded middle opens up, neighbours stay neighbours. */
function spread(pts: Point[], axis: 'x' | 'y') {
  const byPlace = [...pts].sort((a, b) => a[axis] - b[axis]);
  const low = byPlace[0][axis];
  const size = Math.max(byPlace[byPlace.length - 1][axis] - low, 1e-6);
  byPlace.forEach((p, rank) => {
    const k = ((p[axis] - low) / size + rank / (pts.length - 1)) / 2;
    p[axis] = clamp(MIN + (MAX - MIN) * k);
  });
}

/**
 * One position per character, in 0.08..0.92 on both axes. A force layout of 200 steps:
 * every pair pushes apart, each `skyLinks` pair pulls together like a spring, and a weak
 * pull keeps the sky centred; then the result is spread over the whole box. Starting points come from a hash of each name and the
 * work is done in name order, so a character lands in the same place whatever the order
 * of `chars`.
 */
export function layoutSky(chars: Character[]): Point[] {
  const n = chars.length;
  if (n === 0) return [];
  // Work in name order so the result does not depend on the order given.
  const order = nameOrder(chars);
  const sorted = order.map((i) => chars[i]);
  const pts = sorted.map((c) => {
    const h = hash(c.name);
    return { x: 0.2 + 0.6 * ((h & 0xffff) / 0xffff), y: 0.2 + 0.6 * ((h >>> 16) / 0xffff) };
  });
  const links = skyLinks(sorted);
  // Fewer stars spread wider, more stars pack closer, so the sky fills its box.
  const repulse = REPULSE / n;
  const rest = REST / Math.sqrt(n);

  for (let step = 0; step < ITERATIONS; step++) {
    const cool = 1 - step / ITERATIONS;
    const f = pts.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = pts[i].x - pts[j].x;
        let dy = pts[i].y - pts[j].y;
        if (dx === 0 && dy === 0) {
          // Two names with the same start: nudge them apart in a fixed direction.
          dx = 0.001 * (j - i);
          dy = 0.0007;
        }
        const d2 = Math.max(dx * dx + dy * dy, 1e-4);
        const d = Math.sqrt(d2);
        const push = repulse / d2;
        f[i].x += (push * dx) / d;
        f[i].y += (push * dy) / d;
        f[j].x -= (push * dx) / d;
        f[j].y -= (push * dy) / d;
      }
    }
    for (const [a, b] of links) {
      const dx = pts[b].x - pts[a].x;
      const dy = pts[b].y - pts[a].y;
      const d = Math.max(Math.hypot(dx, dy), 1e-6);
      const pull = SPRING * (d - rest);
      f[a].x += (pull * dx) / d;
      f[a].y += (pull * dy) / d;
      f[b].x -= (pull * dx) / d;
      f[b].y -= (pull * dy) / d;
    }
    for (let i = 0; i < n; i++) {
      f[i].x += GRAVITY * (0.5 - pts[i].x);
      f[i].y += GRAVITY * (0.5 - pts[i].y);
      const len = Math.hypot(f[i].x, f[i].y);
      const s = len > MAX_STEP * cool ? (MAX_STEP * cool) / len : 1;
      pts[i].x = clamp(pts[i].x + f[i].x * s);
      pts[i].y = clamp(pts[i].y + f[i].y * s);
    }
  }

  if (n > 2) {
    spread(pts, 'x');
    spread(pts, 'y');
  }
  const out: Point[] = new Array(n);
  order.forEach((orig, k) => (out[orig] = pts[k]));
  return out;
}

/**
 * The index of the nearest point from `points[from]` in direction `dir` (screen axes:
 * up is smaller y), or null when nothing lies that way. Points off the straight line
 * count as farther: the sideways distance is weighted twice.
 */
export function nearestInDirection(points: Point[], from: number, dir: Direction): number | null {
  const o = points[from];
  if (!o) return null;
  let best: number | null = null;
  let bestScore = Infinity;
  points.forEach((p, i) => {
    if (i === from) return;
    const dx = p.x - o.x;
    const dy = p.y - o.y;
    const ahead = dir === 'right' ? dx : dir === 'left' ? -dx : dir === 'down' ? dy : -dy;
    const side = dir === 'left' || dir === 'right' ? dy : dx;
    if (ahead <= 1e-9) return;
    const score = ahead * ahead + 4 * side * side;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

/** Star indices, the most important name first: the active star, what Find matches, its people, the best connected. */
export function nameOrderIn(n: number, links: [number, number][], active: number | null, matches: Set<number> | null): number[] {
  const joined = new Array<number>(n).fill(0);
  const near = new Set<number>();
  for (const [a, b] of links) {
    joined[a]++;
    joined[b]++;
    if (a === active) near.add(b);
    if (b === active) near.add(a);
  }
  const weight = (i: number) => (i === active ? 4000 : 0) + (matches?.has(i) ? 2000 : 0) + (near.has(i) ? 1000 : 0) + joined[i];
  return Array.from({ length: n }, (_, i) => i).sort((a, b) => weight(b) - weight(a) || a - b);
}

/** A name's place under its star in CSS pixels, as CastSky.svelte sets it. */
const NAME = { perLetter: 10, pad: 12, top: 20, height: 24 };
/** Half a star's visible size. */
const STAR = 12;

/** The names that can show without covering each other or another star, taken in `order`. */
export function namesThatFit(points: Point[], names: string[], box: { width: number; height: number }, order: number[]): Set<number> {
  if (!box.width || !box.height) return new Set(order);
  const fits = new Set<number>();
  const taken: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const stars = points.map((p) => ({ x: p.x * box.width, y: p.y * box.height }));
  for (const i of order) {
    const { x, y } = stars[i];
    const half = (names[i].length * NAME.perLetter + NAME.pad) / 2;
    const r = { x0: x - half, x1: x + half, y0: y + NAME.top, y1: y + NAME.top + NAME.height };
    const clear =
      taken.every((t) => r.x1 < t.x0 || r.x0 > t.x1 || r.y1 < t.y0 || r.y0 > t.y1) &&
      stars.every((s, j) => j === i || s.x + STAR < r.x0 || s.x - STAR > r.x1 || s.y + STAR < r.y0 || s.y - STAR > r.y1);
    // The first is the star you are on: its name always shows.
    if (!clear && fits.size) continue;
    fits.add(i);
    taken.push(r);
  }
  return fits;
}
