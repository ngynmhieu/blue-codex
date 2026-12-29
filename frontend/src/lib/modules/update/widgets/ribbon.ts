/**
 * The update's ribbon: gold, lying flat on the right page of the Library's open book,
 * with the new version written down it and a wax seal to press. The seal is pressed in,
 * the number counts the download and the gold runs down the ribbon with it. Put off, only
 * its tip shows at the page's edge.
 *
 * It is drawn on a layer of its own over the hero (transparent around the ribbon), of the
 * same size and with the same cells. Lengths are in units of 1/220 of the hero's height
 * (2 CSS pixels), so the ribbon is as big at every display scaling.
 */
import { pageTop, reducedMotion, type Scene } from '$lib/shared/dither';

const UNITS = 220;
/** The ribbon's middle, across the right page (0 at the gutter, 1 at its outer edge). */
export const MIDDLE = 0.705;
const HALF_WIDTH = 15;
const TOP = pageTop(MIDDLE) * UNITS;
/** How far down it reaches: just short of the hero's bottom; and how much shows when put off. */
const LONG = 0.99 * UNITS - TOP;
const TIP = 15;
/** How deep the cut in its end is. */
const CUT = 9;
/** The seal's middle, down the ribbon, and the pressed-in part's radius. */
const SEAL = LONG - 20;
const PRESSED = 11.2;
/** The room for the number, between the page's edge and the seal. */
const ROOM = SEAL - 21;
const LETTERS = { largest: 22, smallest: 12 };

const GOLD = 1.08;
const INK = 0.02;
/** The page in the ribbon's shadow. */
const SHADE = 0.18;

export const RIBBON_FONT = '700 22px "Cormorant Garamond"';

export interface Look {
  /** Put off: only the tip shows. */
  tip: boolean;
  /** How much of it is gold, 0..1. */
  gold: number;
  pointed: boolean;
  /** The seal has been pressed. */
  pressed: boolean;
}

/** Where the ribbon is right now; it outlives the scenes, so a change goes on from there. */
export const rest = () => ({ long: 0, light: 0, pressed: false, since: 0, last: 0 });
export type Now = ReturnType<typeof rest>;

/** Is the point on a letter? Both in units: `across` the ribbon from its middle, and `along` from the first letter. */
interface Words {
  long: number;
  at(across: number, along: number): boolean;
}
export const NO_WORDS: Words = { long: 0, at: () => false };

/** Writes `text` to be read down the ribbon, at one mask pixel per dither cell. Load the font first. */
export function writeDown(text: string, cellsPerUnit: number): Words {
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d', { willReadFrequently: true });
  if (!c) return NO_WORDS;
  const font = (size: number) => RIBBON_FONT.replace('22px', `${size * cellsPerUnit}px`);
  const width = (size: number) => ((c.font = font(size)), c.measureText(text).width / cellsPerUnit);
  let size = LETTERS.largest;
  while (size > LETTERS.smallest && width(size) > ROOM - 1) size--;
  const long = width(size) + 2;
  const w = (canvas.width = Math.ceil(long * cellsPerUnit));
  const h = (canvas.height = Math.ceil(size * 2 * cellsPerUnit));
  if (!w || !h) return NO_WORDS;
  const line = size * 1.3;
  c.font = font(size); // Setting the size reset the canvas.
  c.fillText(text, cellsPerUnit, line * cellsPerUnit);
  const px = c.getImageData(0, 0, w, h).data;
  // The middle of the small letters lies on the middle of the ribbon.
  const middle = line - size * 0.215;
  return {
    long,
    at(across, along) {
      const x = Math.floor(along * cellsPerUnit);
      const y = Math.floor((middle - across) * cellsPerUnit);
      return x >= 0 && x < w && y >= 0 && y < h && px[(y * w + x) * 4 + 3] > 90;
    },
  };
}

const arrow = (x: number, y: number) =>
  (Math.abs(x) < 1.6 && y > -8 && y < 6) || (Math.abs(Math.abs(x) + y - 7) < 2.1 && y > 0 && Math.abs(x) < 7);

/** The dark wax at (x, y) from its middle, or -1 off it: a melted edge, a pressed-in middle, a gold arrow. */
function seal(x: number, y: number, light: number): number {
  const d = Math.hypot(x, y);
  if (d > 20.2) return -1;
  const angle = Math.atan2(y, x);
  const edge = 16.6 + 0.9 * Math.sin(3 * angle + 0.7) + 0.7 * Math.sin(5 * angle + 2) + 0.4 * Math.sin(8 * angle);
  if (d > edge + 1.4) return -1;
  if (d > edge) return INK;
  if (d < PRESSED && arrow(x, y - 0.5)) return GOLD;
  const lit = (-x * 0.6 - y * 0.8) / Math.max(1, d); // The light comes from the top left.
  if (Math.abs(d - PRESSED) < 0.9) return lit > 0.1 ? INK : 0.5;
  if (d < PRESSED) return 0.07 + 0.05 * light - 0.05 * lit;
  const round = 1 - Math.abs((d - PRESSED) / (edge - PRESSED) - 0.5) * 1.2;
  return Math.min(0.49, 0.13 + 0.05 * light + 0.46 * Math.max(0, lit) * round);
}

/** Moves `now` towards the look, once for each frame; at once under reduced motion. */
function move(now: Now, look: Look, t: number) {
  const part = reducedMotion() ? 1 : 1 - Math.exp(-Math.min(0.1, t - now.last) / 0.22);
  now.last = t;
  now.long += ((look.tip ? TIP : LONG) - now.long) * part;
  now.light += ((look.pointed ? 1 : 0) - now.light) * part;
  if (look.pressed !== now.pressed) {
    now.pressed = look.pressed;
    now.since = t;
  }
}

/** The end of the ribbon is cut like a swallow's tail. */
const end = (long: number, x: number) => long - CUT * (1 - Math.abs(x) / HALF_WIDTH);

/** `half`: the book's half-width in canvas widths, as for `codexPage`. */
export const ribbon =
  (words: Words, look: Look, now: Now, half: number): Scene =>
  (x, y, t, _light, a) => {
    if (t !== now.last) move(now, look, t);
    const X = (x - 0.5 - MIDDLE * half) * a * UNITS;
    if (Math.abs(X) > 24 || y < 0.5) return -1;
    const still = reducedMotion();
    // It follows the paper; the wax does not lean with it.
    const down = (y - pageTop((x - 0.5) / half)) * UNITS;
    if (down < 0) return -1;
    const Y = y * UNITS - TOP - SEAL;
    const sealed = now.long > LONG - 3;
    if (sealed) {
      const press = now.pressed && !still ? Math.max(0, 1 - Math.abs(t - now.since - 0.16) / 0.16) : 0;
      const size = 1 + 0.05 * now.light - 0.12 * press;
      const wax = seal(X / size, Y / size, now.light);
      if (wax >= 0) return wax;
    }
    if (Math.abs(X) < HALF_WIDTH && down < end(now.long, X)) {
      if (down < 1.6) return 0.12; // The paper's edge runs on over it: it is bound in the book.
      const gold = down / LONG < look.gold;
      if (now.long > ROOM && words.at(X, down - 1.5 - (ROOM - words.long) / 2)) return gold ? INK : 0.5;
      if (Math.abs(Math.abs(X) - (HALF_WIDTH - 2.5)) < 0.8) return gold ? 0.5 : 0.12;
      if (!gold) return 0.17;
      // Now and then a gloss runs down it.
      const gloss = still ? 0 : 0.25 * Math.exp(-((down / LONG - ((t * 0.42) % 2.6)) ** 2) / 0.02);
      return Math.max(0.55, 0.92 + (0.05 * X) / HALF_WIDTH + gloss);
    }
    if (Math.abs(X - 1.5) < HALF_WIDTH && down < end(now.long, X - 1.5) + 1.5) return SHADE;
    return sealed && seal(X - 2, Y - 2, 0) >= 0 ? SHADE : -1;
  };
