/**
 * The comet that a newer version comes as, drawn over the Library's night on the same
 * cells: a gold head, a tail going up to the left, and the version's number (or the
 * download's percentage) in night dots just behind the head. After Later only a small gold
 * star is left where the head was.
 *
 * The whole frame is drawn into one buffer when its first cell is asked for; the scene then
 * only looks cells up. A cell without the comet is transparent.
 */
import { BAYER8, cellNoise, reducedMotion, type NightStage, type Scene } from '$lib/shared/dither';
import { FIGURES } from './figures';

export interface Look {
  state: 'offered' | 'later' | 'working' | 'flying';
  /** The number behind the head. */
  text: string;
  /** How far the download is, 0..1: the gold runs that far down the tail. */
  gold: number;
  /** The comet is pointed at or has the keyboard. */
  pointed: boolean;
  /** When the flight began, in the engine's seconds. */
  since: number;
}

/** Values that move a little with each frame, kept from one scene to the next. */
export interface Now {
  p: number;
  vis: number;
  hot: number;
  star: number;
}

export const rest = (): Now => ({ p: 0, vis: 0, hot: 0, star: 0 });

/** The tail's angle. */
const TILT = 0.22;
const COS = Math.cos(TILT);
const SIN = Math.sin(TILT);
/** The tail's length in cells. */
const LENGTH = 165;
const FLIGHT_S = 1.7;
const GOLD = 1.2;

/** The number's width in cells. Characters without a shape are left out. */
export function numberWidth(text: string): number {
  let width = 0;
  for (const c of text) if (FIGURES[c]) width += FIGURES[c][0].length + 1;
  return Math.max(0, width - 1);
}

export function cometScene(stage: NightStage, look: Look, now: Now): Scene {
  const { w, h, head } = stage;
  const cells = new Float64Array(w * h);
  // A long number needs more solid gold behind the head.
  const solid = Math.max(42, Math.floor(28 + numberWidth(look.text) / 2));

  function set(x: number, y: number, L: number) {
    const cx = Math.round(x);
    const cy = Math.round(y);
    if (cx >= 0 && cy >= 0 && cx < w && cy < h) cells[cy * w + cx] = L;
  }

  /** A cell of the comet, which appears through the dots. */
  function put(x: number, y: number, L: number) {
    if (now.vis < 0.99 && now.vis <= BAYER8[Math.round(y) & 7][Math.round(x) & 7]) return;
    set(x, y, L);
  }

  function figures(hx: number, hy: number) {
    const middle = 19 + numberWidth(look.text) / 2;
    const left = Math.round(hx - middle);
    let x = 0;
    for (const c of look.text) {
      const rows = FIGURES[c];
      if (!rows) continue;
      // Each figure stands on the tail's line.
      const top = Math.round(hy - (middle - x - rows[0].length / 2) * Math.tan(TILT)) - 5;
      rows.forEach((row, j) => [...row].forEach((dot, i) => dot === '#' && put(left + x + i, top + j, 0)));
      x += rows[0].length + 1;
    }
  }

  function comet(T: number, gone: number) {
    const far = (w - head.x + 190) / COS;
    const hx = head.x + gone * gone * far * COS;
    const hy = head.y + gone * gone * far * SIN;
    const goldTo = solid + 2 + now.p * 150;
    for (let y = Math.max(0, Math.floor(hy - 60)); y < Math.min(h, hy + 16); y++) {
      for (let x = Math.max(0, Math.floor(hx - LENGTH - 4)); x < Math.min(w, hx + 14); x++) {
        // How far behind the head, and how far beside its line.
        const t = (hx - x) * COS + (hy - y) * SIN;
        const v = -(hx - x) * SIN + (hy - y) * COS;
        if (t < 9) {
          if (Math.hypot(t - 1, v) < 12 + now.hot * 1.2) put(x, y, GOLD);
          if (t <= 0) continue;
        }
        const half = 8.4 + 3.6 * Math.exp(-((t / 15) ** 2)) - t * 0.013;
        if (Math.abs(v) > half || t > LENGTH) continue;
        // Each row of the tail ends somewhere else.
        const row = cellNoise(Math.round(v) + 40, 7);
        const k = t / (LENGTH * (0.55 + 0.45 * row));
        if (k > 1) continue;
        if (t < solid) {
          put(x, y, GOLD);
          continue;
        }
        const wave = 0.08 * Math.sin(t * 0.16 + T * 2.4 + row * 4);
        const L =
          t < goldTo + 8 * row
            ? 1.02 - 0.62 * k + wave
            : 0.5 * (1 - k) + wave * 0.6 + 0.6 * Math.max(0, 1 - (t - solid) / (16 + 14 * row)) * (1 - now.p);
        if (L > 0.03) put(x, y, L);
      }
    }
    figures(hx, hy);
  }

  function star(T: number) {
    const R = Math.round((4 + Math.sin(T * 1.4) * 0.8) * now.star);
    const { x, y } = head;
    set(x, y, GOLD);
    for (let a = 1; a <= R; a++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) set(x + a * dx, y + a * dy, GOLD);
    for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) set(x + dx, y + dy, GOLD);
  }

  function draw(t: number) {
    const still = reducedMotion();
    const ease = (from: number, to: number, by: number) => (still ? to : from + (to - from) * by);
    const later = look.state === 'later';
    now.p = ease(now.p, look.gold, 0.1);
    now.vis = ease(now.vis, later ? 0 : 1, 0.1);
    now.hot = ease(now.hot, look.pointed ? 1 : 0, 0.2);
    now.star = ease(now.star, later ? 1 : 0, 0.12);
    const T = still ? 0 : t;
    cells.fill(-1);
    const gone = look.state === 'flying' ? Math.min(1, Math.max(0, (t - look.since) / FLIGHT_S)) : 0;
    if (now.vis > 0.01) comet(T, gone);
    if (now.star > 0.01) star(T);
  }

  let frame = NaN;
  return (x, y, t) => {
    if (t !== frame) {
      frame = t;
      draw(t);
    }
    return cells[Math.floor(y * h) * w + Math.floor(x * w)];
  };
}
