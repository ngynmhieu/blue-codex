/**
 * The setup window's picture: a big codex seen close up, whose cover turns as Blue Codex
 * is installed. The scene is told how far it is open (0 closed, 1 open) and works out the
 * rest: the cover narrows as it turns on the spine and leans out of the picture, the page
 * block waits under it, and the whole book slides so that the open pages end up centred.
 *
 * Lengths are in window heights. The book runs off the bottom of the window.
 */
import { coverageToInk, type Scene } from '$lib/shared/dither';

/** One page's width, half its height, and the book's middle. */
const W = 0.74;
const H = 0.56;
const MIDDLE = 0.93;
/** How much taller the cover's free edge looks when it points at the reader. */
const LEAN = 0.22;
/** How high the open pages swell. */
const SWELL = 0.04 * H;
const GOLD = 1.08;

export interface Line {
  text: string;
  side: 'left' | 'right';
  row: number;
  gold?: boolean;
}

/** Few and large: at 100 % scaling a cell is two whole pixels, and small letters break up. */
export const LINES: Line[] = [
  { text: 'Who speaks,', side: 'left', row: 0 },
  { text: 'and to whom;', side: 'left', row: 1 },
  { text: 'names that never', side: 'left', row: 2 },
  { text: 'change.', side: 'left', row: 3 },
  { text: 'Every line,', side: 'right', row: 0 },
  { text: 'từng câu thoại,', side: 'right', row: 1, gold: true },
  { text: 'read ahead,', side: 'right', row: 2 },
  { text: 'as you play.', side: 'right', row: 3 },
];

export const LINE_FONT = '700 42px "Cormorant Garamond"';
export const LETTER_FONT = '600 210px "Cormorant Garamond"';

/** How much of a point is covered, 0..1; both coordinates run 0..1. */
type Mask = (x: number, y: number) => number;
export interface Print {
  letter: Mask;
  ink: Mask;
  gold: Mask;
}
const NOTHING: Mask = () => 0;
export const NO_PRINT: Print = { letter: NOTHING, ink: NOTHING, gold: NOTHING };

/** Draws at one mask pixel per dither cell, so a stroke lands on whole cells. */
function mask(width: number, height: number, scale: number, draw: (c: CanvasRenderingContext2D) => void): Mask {
  const canvas = document.createElement('canvas');
  const w = (canvas.width = Math.round(width * scale));
  const h = (canvas.height = Math.round(height * scale));
  const c = canvas.getContext('2d');
  if (!c || !w || !h) return NOTHING;
  c.scale(scale, scale);
  draw(c);
  const px = c.getImageData(0, 0, w, h).data;
  const cover = new Float32Array(w * h).map((_, i) => coverageToInk(px[i * 4 + 3] / 255));
  return (x, y) => (x < 0 || x >= 1 || y < 0 || y >= 1 ? 0 : cover[Math.floor(y * h) * w + Math.floor(x * w)]);
}

/**
 * The B on the cover and the writing on the pages, for a window `height` CSS pixels high
 * and dither cells of `cell` CSS pixels. Load both fonts first.
 */
export function printCodex(height: number, cell: number): Print {
  const page = W * height;
  const tall = 2 * H * height;
  const lines = (gold: boolean) =>
    mask(2 * page, tall, 1 / cell, (c) => {
      c.font = LINE_FONT;
      for (const l of LINES) if (!!l.gold === gold) c.fillText(l.text, l.side === 'left' ? 40 : page + 44, 94 + l.row * 56);
    });
  return {
    letter: mask(page, tall, 1 / cell, (c) => {
      c.font = LETTER_FONT;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('B', page * 0.52, tall * 0.32);
    }),
    ink: lines(false),
    gold: lines(true),
  };
}

const smooth = (v: number) => v * v * (3 - 2 * v);
const STARS = Array.from({ length: 40 }, (_, i) => {
  const at = (n: number) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  return { x: at(i + 3), y: at(i + 71) * 0.42, rate: 0.8 + at(i + 9), i };
  // None behind the name, the word to press or the Close button.
}).filter(({ x, y }) => !(y > 0.07 && y < 0.3 && (x < 0.52 || x > 0.72)) && !(y < 0.1 && x > 0.92));

function sky(x: number, y: number, t: number, a: number): number {
  let L = 0;
  if (y > 0.45) return L;
  for (const s of STARS) {
    const dx = (x - s.x) * a;
    const dy = y - s.y;
    const d = dx * dx + dy * dy;
    if (d < 0.0004) L = Math.max(L, (0.34 + 0.1 * Math.sin(t * s.rate + s.i)) * Math.exp(-d / 0.00004));
  }
  return L;
}

/** A page's paper and writing: `u` 0 at the fold to 1 at the edge, `v` 0 at the top to 1. */
function paper(print: Print, u: number, v: number, left: boolean): number {
  if (u > 0.97) return 0.2;
  const x = left ? (1 - u) / 2 : (1 + u) / 2;
  if (print.gold(x, v) > 0.45) return GOLD;
  const L = 0.44 - 0.24 * Math.exp((-u * u) / 0.006) - (left ? 0.05 : 0);
  return L * (1 - 0.9 * print.ink(x, v));
}

function cover(print: Print, u: number, v: number): number {
  if (print.letter(u, v) > 0.5) return GOLD;
  if (u < 0.05) return 0.14;
  const L = Math.min(0.47, 0.45 - 0.16 * u - 0.08 * (2 * v - 1));
  const edge = Math.min((u - 0.05) * W, (1 - u) * W, 2 * H * v) / W;
  return (edge > 0.05 && edge < 0.075) || (edge > 0.095 && edge < 0.105) ? L * 0.45 : L;
}

export const openingCodex =
  (print: Print, open: () => number): Scene =>
  (x, y, t, light, a) => {
    const k = smooth(Math.min(1, Math.max(0, open())));
    const across = Math.cos(Math.PI * k);
    const out = Math.sin(Math.PI * k);
    // From the spine, which starts half a page left of the middle and ends in it.
    const X = (x - 0.5) * a + (W / 2) * (1 - k);
    const Y = y - MIDDLE;
    const shade = 1 - 0.35 * out;
    const swell = (u: number) => SWELL * k * Math.sin(Math.PI * Math.min(1, u));
    let L = sky(x, y, t, a);

    if (X >= 0 && X <= W && Math.abs(Y + swell(X / W)) < H * 0.97)
      L = paper(print, X / W, ((Y + swell(X / W)) / H + 1) / 2, false) * shade;
    else if (X > W && X < W * 1.035 && Math.abs(Y) < H * 0.95) L = (y * 90) % 1 < 0.5 ? 0.3 : 0.14;

    if (Math.abs(across) > 0.02) {
      const u = X / (W * across);
      const v = (Y + (across < 0 ? swell(u) : 0)) / (1 + LEAN * out * u) / H;
      if (u >= 0 && u <= 1 && Math.abs(v) < 1) {
        const at = (v + 1) / 2;
        L = across > 0 ? cover(print, u, at) * (1 - 0.45 * out) : paper(print, u, at, true) * shade;
      }
    }
    if (L >= 0.5) return L;
    const near = ((x - light.x) * a) ** 2 + (y - light.y) ** 2;
    return Math.min(0.49, L + light.on * 0.08 * Math.exp(-near / 0.05));
  };
