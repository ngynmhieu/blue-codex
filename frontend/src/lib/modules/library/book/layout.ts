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
