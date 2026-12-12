/**
 * The writing on the open codex page (the Library's opening image), as coverage masks
 * in "page space": `u` in -1..1 across the spread (0 at the gutter) and `r` in 0..0.5
 * down from the top of the page. The scene samples the masks per cell, so the letters
 * follow the curve of the paper. See frontend/docs/dithering_guidelines.md, "Writing
 * on a page".
 */

import { smooth } from './scenes/math';

/** Coverage of the writing at page point (u, r), each 0..1. */
export interface PageText {
  /** Dark ink: the ordinary lines. */
  ink(u: number, r: number): number;
  /** The gold line: the translation that writes itself in. */
  gold(u: number, r: number): number;
  /** Where the gold line starts and ends across the spread, in u, as measured when drawn. */
  goldSpan: readonly [number, number];
}

/** No writing at all (used before fonts load, and where there is no 2D canvas). */
export const NO_TEXT: PageText = { ink: () => 0, gold: () => 0, goldSpan: [0, 0] };

/** One line of writing: which page, which row (0 at the top), and whether it is the gold one. */
export interface PageLine {
  text: string;
  side: 'left' | 'right';
  row: number;
  gold?: boolean;
}

/** The copy on the Library's open book: generic lines about the app, never game script. */
export const PAGE_LINES: PageLine[] = [
  { text: 'Who speaks, and to whom;', side: 'left', row: 0 },
  { text: 'the names that never change;', side: 'left', row: 1 },
  { text: 'the words a knight would use', side: 'left', row: 2 },
  { text: 'to a princess, or a friend.', side: 'left', row: 3 },
  { text: 'Every line, read ahead,', side: 'right', row: 0 },
  { text: 'Từng câu thoại, dịch sẵn,', side: 'right', row: 1, gold: true },
  { text: 'shown under the picture', side: 'right', row: 2 },
  { text: 'like subtitles, as you play.', side: 'right', row: 3 },
];

/** Page space only reaches half way down the page; the text sits in that top half. */
const RMAX = 0.5;

/**
 * Where a line starts across the spread: the left page's margin, or just past the
 * gutter. The left start is far enough out that at the 960 px minimum window (an 864 px
 * book) the longest left line ends at u ≈ −0.05, short of the gutter, and still inside
 * the stacked page edges (|u| > 0.965) at any width.
 */
const START_U = { left: -0.8, right: 0.14 } as const;

/** Baseline of row 0, and the step between rows, in r. */
const ROW0_R = 0.1;
const ROW_STEP_R = 0.085;

/** The writing's face: bundled in app.css (weight 700, latin and vietnamese). */
const FONT_WEIGHT = 700;
const FONT_FAMILY = '"Cormorant Garamond"';
/** Font size at the reference hero height of 440 CSS px; it scales with the height. */
const FONT_PX_AT_440 = 28;

/** The mask's size in pixels and the font size in px. */
export interface MaskSize {
  width: number;
  height: number;
  fontPx: number;
}

/**
 * The offscreen mask for a book `width` CSS pixels wide (u −1..1, the whole spread) on
 * a hero `height` CSS pixels tall, drawn at the dither's own resolution: `cell` is the
 * hero canvas's cell size in CSS pixels (its cellPx / devicePixelRatio), so one mask
 * pixel is one dither cell. The mask is `round(width / cell)` × `round(0.42·height /
 * cell)` pixels (r 0..0.5 is 0.42 of the hero's height) and the font
 * `28·height/440 / cell` px.
 */
export function maskSize(book: { width: number; height: number }, cell: number): MaskSize {
  return {
    width: Math.round(book.width / cell),
    height: Math.round((RMAX * 0.84 * book.height) / cell),
    fontPx: (FONT_PX_AT_440 * book.height) / 440 / cell,
  };
}

/**
 * A mask pixel's coverage (0..1) as ink: under 0.2 (a glyph's faint antialiased edge)
 * is none, from 0.6 it is full, smooth between. A stroke thinner than a cell still
 * covers its cell by about half, so it keeps one solid cell instead of breaking into
 * dots.
 */
export function coverageToInk(coverage: number): number {
  return smooth(0.2, 0.6, coverage);
}

/** Cells of slack past the gold line's measured end, so its last letter is never cut. */
const GOLD_PAD_CELLS = 2;

/** Where the gold line ends, in u: its start plus its measured width (in mask px) and the pad. */
export function goldEnd(from: number, textPx: number, maskWidth: number): number {
  return from + (2 * (textPx + GOLD_PAD_CELLS)) / maskWidth;
}

/** Where `line` starts in the mask, in mask pixels: its page margin and its row's baseline. */
export function lineOrigin(line: PageLine, size: { width: number; height: number }): { x: number; y: number } {
  return {
    x: ((START_U[line.side] + 1) / 2) * size.width,
    y: ((ROW0_R + line.row * ROW_STEP_R) / RMAX) * size.height,
  };
}

/**
 * Draws `lines` once into an offscreen canvas sized for the book they will be shown on
 * (`book`: the spread's width and the hero's height, in CSS pixels; `cell`: the dither
 * cell in CSS pixels; see `maskSize`), and returns the two masks (coverage turned into
 * ink by `coverageToInk`) and the gold line's span (measured, plus two cells). The font
 * scales with the hero height, one mask pixel per cell, so every stroke lands on the
 * cell grid it is shown on: rebuild it when the book, the hero or the display scaling
 * changes. The font
 * must already be loaded (`document.fonts.load(font, text)`, with the text so the
 * vietnamese subset loads too), otherwise the canvas falls back to another face. Ink
 * is drawn in the red channel and gold in green. Returns `NO_TEXT` when there is no
 * 2D context (jsdom) or the book is empty.
 */
export function rasterizePageText(
  lines: PageLine[],
  book: { width: number; height: number },
  cell: number,
): PageText {
  const size = maskSize(book, cell);
  const { width: MW, height: MH } = size;
  if (MW <= 0 || MH <= 0 || typeof document === 'undefined') return NO_TEXT;
  const canvas = document.createElement('canvas');
  canvas.width = MW;
  canvas.height = MH;
  let c: CanvasRenderingContext2D | null = null;
  try {
    c = canvas.getContext('2d');
  } catch {
    c = null;
  }
  if (!c) return NO_TEXT;

  c.textBaseline = 'alphabetic';
  c.font = `${FONT_WEIGHT} ${size.fontPx}px ${FONT_FAMILY}`;
  let goldSpan: [number, number] = [0, 0];
  for (const line of lines) {
    const { x, y } = lineOrigin(line, size);
    // Channel masks, not colours shown on screen: red is ink, green is gold.
    c.fillStyle = line.gold ? '#0f0' : '#f00';
    c.fillText(line.text, x, y);
    if (line.gold) {
      const from = START_U[line.side];
      goldSpan = [from, goldEnd(from, c.measureText(line.text).width, MW)];
    }
  }
  const px = c.getImageData(0, 0, MW, MH).data;
  const ink = new Float32Array(MW * MH);
  const gold = new Float32Array(MW * MH);
  for (let i = 0; i < MW * MH; i++) {
    const alpha = px[i * 4 + 3] / 255;
    ink[i] = coverageToInk((px[i * 4] / 255) * alpha);
    gold[i] = coverageToInk((px[i * 4 + 1] / 255) * alpha);
  }
  const sample = (arr: Float32Array, u: number, r: number): number => {
    if (r < 0 || r >= RMAX || u < -1 || u >= 1) return 0;
    return arr[Math.floor((r / RMAX) * MH) * MW + Math.floor(((u + 1) / 2) * MW)] ?? 0;
  };
  return { ink: (u, r) => sample(ink, u, r), gold: (u, r) => sample(gold, u, r), goldSpan };
}
