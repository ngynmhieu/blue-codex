/**
 * Where the book lies in the window. Only sums, in CSS pixels, from the corner of the
 * area under the title bar.
 */
import { smooth } from '$lib/shared/dither';

export interface Area {
  width: number;
  height: number;
  /** The size of a dither cell: two pixels of the screen. */
  cell: number;
}

export interface BookShape {
  /** The gutter, across the window. */
  middle: number;
  /** The width of one page. */
  half: number;
  top: number;
  /** The height of a page. It runs off the bottom of the window. */
  height: number;
}

/** How much of the page lies below the window. */
const BELOW = 30;

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/**
 * The book: `open` 0 is low and small, as on the opening; 1 is as wide as the window.
 * Wide open it is a whole number of cells, so that one dot of a page's picture is one
 * dot on the screen.
 */
export function bookShape({ width, height, cell }: Area, open: number): BookShape {
  const whole = (v: number) => Math.round(v / cell) * cell;
  const half = whole(width / 2 - Math.max(18, width * 0.0155));
  const top = whole(96);
  const tall = whole(height - top + BELOW);
  const now = mix(whole(width * 0.43), half, open);
  return { middle: whole(width / 2), half: now, top: mix(whole(height * 0.4), top, open), height: (tall * now) / half };
}

/** Which spread shows, and how. `at` is the place in the book: 0 the opening, 1 the first stamps. */
export interface Opened {
  /** The spread on the left of the turning page; the next one is on its right. */
  spread: number;
  /** 0 the page lies on the right, 1 it has been turned. */
  turn: number;
  /** 0 as on the opening, 1 wide open. */
  open: number;
}

export function opened(at: number, spreads: number): Opened {
  const spread = Math.max(0, Math.min(spreads - 2, Math.floor(at)));
  const f = at - spread;
  // The first page waits until the book has come up.
  return { spread, open: smooth(0, 0.62, at), turn: spread === 0 ? smooth(0.42, 1, f) : smooth(0.06, 0.94, f) };
}

/** From this width on, the opening's lines are so large that they stay in dots. */
export const LINES_IN_DOTS_FROM = 1700;

/** How the stamps stand on one page. */
export interface Grid {
  cols: number;
  rows: number;
}

/** From this height on a page has room for large words and more rows. */
const TALL = 900;

/** `things` counts the games and "Add a game". Few of them are larger. `page` is the page of the open book. */
export function gridFor(things: number, { half, height }: BookShape): Grid {
  if (things <= 4) return { cols: 2, rows: 1 };
  if (height > TALL) {
    if (things <= 12) return { cols: 3, rows: 2 };
    return { cols: half > 1100 ? 4 : 3, rows: 3 };
  }
  return { cols: half > 760 ? 4 : half > 520 ? 3 : 2, rows: 2 };
}

const onPage = ({ cols, rows }: Grid) => cols * rows;

/** All spreads: the opening, and as many as the stamps need. */
export const spreadsFor = (things: number, grid: Grid) => 1 + Math.max(1, Math.ceil(things / (2 * onPage(grid))));

/** The spread on which the stamp `n` is, counted from 0. */
export const spreadOf = (n: number, grid: Grid) => 1 + Math.floor(n / (2 * onPage(grid)));

/** The first stamp of a page of stamps. */
export const firstOn = (spread: number, side: 'L' | 'R', grid: Grid) =>
  ((spread - 1) * 2 + (side === 'R' ? 1 : 0)) * onPage(grid);

/** A place for a stamp, in CSS pixels from the page's corner; whole cells. */
export interface Place {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A page of stamps. */
export interface Album {
  margin: number;
  /** Where the number of games stands: its top, and the size of its letters. */
  head: { y: number; size: number };
  places: Place[];
  /** The width that a name may take. */
  name: number;
}

/** Room under a stamp for its name. */
export const NAME_BELOW = 13;

/** Where the stamps stand on a page of the open book. */
export function album({ half, height }: BookShape, { cols, rows }: Grid, cell: number, [small, large]: [number, number]): Album {
  const whole = (v: number) => Math.round(v / cell) * cell;
  const tall = height > TALL;
  const margin = Math.round(half * 0.08);
  const gap = Math.round(half * 0.04);
  const size = tall ? large : small;
  const y = Math.round(height * 0.09);
  const first = y + Math.round(size * 1.3) + (tall ? 28 : 12);
  const across = Math.floor((half - 2 * margin - (cols - 1) * gap) / cols);
  const down = Math.floor((height - BELOW - first - 14) / rows);
  const h = Math.min(down - 48, Math.floor((across * 4) / 3));
  const w = Math.round(h * 0.75);
  const lower = Math.max(0, Math.round((down - 60 - h) * 0.4));
  const places = Array.from({ length: cols * rows }, (_, k) => ({
    x: whole(margin + (k % cols) * (across + gap) + (across - w) / 2),
    y: whole(first + Math.floor(k / cols) * down + lower),
    w: whole(w),
    h: whole(h),
  }));
  return { margin, head: { y, size }, places, name: across + gap * 0.7 };
}
