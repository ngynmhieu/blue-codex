/**
 * The three dither tones, read from the design tokens (tokens.css) so the art
 * always matches the theme. Colours are never hard-coded here.
 */

/** An sRGB colour as [red, green, blue], each 0..255. */
export type RGB = [number, number, number];

/**
 * Which dark tone to use: `night` for art across the page (--night-100, melts into it)
 * and `field` for small art and cards (--field-700).
 */
export type Ground = 'night' | 'field';

const HEX = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;

/** Parses `#rrggbb`. Anything else, including an empty string, is black. */
function parseHex(value: string): RGB {
  const m = HEX.exec(value.trim());
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [0, 0, 0];
}

/**
 * The value of a CSS custom property as seen from `el`, or '' if it is not set.
 * The computed style comes first; the element's own inline style is the fallback,
 * because jsdom (the test DOM) does not report inline custom properties of a
 * detached element through getComputedStyle.
 */
function readVar(name: string, el: Element): string {
  const computed = getComputedStyle(el).getPropertyValue(name);
  return computed || (el as HTMLElement).style.getPropertyValue(name);
}

/**
 * Returns [dark, mid, bright] for the ground: the dark tone from --night-100 or
 * --field-700, the mid tone from --lapis, the bright tone from --gold. Reads from
 * `el` (default: the root element), so a subtree can set its own palette.
 */
export function readPalette(
  ground: Ground,
  el: Element = document.documentElement,
): [RGB, RGB, RGB] {
  const dark = ground === 'night' ? '--night-100' : '--field-700';
  return [
    parseHex(readVar(dark, el)),
    parseHex(readVar('--lapis', el)),
    parseHex(readVar('--gold', el)),
  ];
}
