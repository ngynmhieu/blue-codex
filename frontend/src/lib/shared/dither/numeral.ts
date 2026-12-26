/**
 * A chapter's big mark, as a dithered lamp: a Roman numeral, or a diamond for a
 * chapter without a number. Dim lapis while covered; gold light rises inside it.
 */
import { smooth } from './scenes/math';
import type { Scene } from './scenes';

/** The mark's box in CSS pixels, and the font to load before drawing one. */
export const NUMERAL = { width: 165, height: 135, font: '600 158px "Cormorant Garamond"' };
/** Mask pixels per CSS pixel. */
const FINE = 2;

const ONES = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];
const TENS = ['', 'X', 'XX', 'XXX', 'XL', 'L', 'LX', 'LXX', 'LXXX', 'XC'];
/** 1 to 99 in Roman numerals; '' for anything else. */
export const roman = (n: number): string => (n >= 1 && n < 100 ? TENS[Math.floor(n / 10)] + ONES[n % 10] : '');

/** Is (x, y), both 0..1 in the mark's box, inside the letters? */
export type Shape = (x: number, y: number) => boolean;

/** Four curved points around (0.36, 0.46). */
export const diamond: Shape = (x, y) => {
  const dx = Math.abs(x - 0.36) * NUMERAL.width;
  const dy = Math.abs(y - 0.46) * NUMERAL.height;
  return (dx / 56) ** 0.8 + (dy / 56) ** 0.8 < 1;
};

/** Draws the letters once (a wide numeral is squeezed to fit). Empty without a 2D context (jsdom). */
export function letters(text: string): Shape {
  const width = NUMERAL.width * FINE;
  const height = NUMERAL.height * FINE;
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const c = canvas.getContext('2d', { willReadFrequently: true });
  if (!c) return () => false;
  c.font = NUMERAL.font;
  const fit = Math.min(1, (NUMERAL.width - 26) / c.measureText(text).width);
  c.setTransform(FINE * fit, 0, 0, FINE, 4 * FINE, 0);
  c.fillText(text, 0, 114);
  const px = c.getImageData(0, 0, width, height).data;
  return (x, y) => px[(Math.floor(y * height) * width + Math.floor(x * width)) * 4 + 3] > 110;
}

/** The mark with its light at `level`: 0 dark, 1 full. The light has a soft upper edge. */
export function lamp(shape: Shape, level: number): Scene {
  const edge = 0.9 - level * 1.05;
  return (x, y) => {
    if (!shape(x, y)) return 0;
    const dim = 0.26 - 0.08 * smooth(0.25, 0.8, y);
    if (level <= 0) return dim;
    return dim + (0.97 - 0.17 * (1 - y) - dim) * smooth(edge - 0.14, edge + 0.2, y);
  };
}
