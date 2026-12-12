/**
 * The writing on the open codex page (the Library's opening image), as coverage masks
 * in "page space": `u` in -1..1 across the spread (0 at the gutter) and `r` in 0..0.5
 * down from the top of the page. The scene samples the masks per cell, so the letters
 * follow the curve of the paper. See frontend/docs/dithering_guidelines.md, "Writing
 * on a page".
 */

/** Coverage of the writing at page point (u, r), each 0..1. */
export interface PageText {
  /** Dark ink: the ordinary lines. */
  ink(u: number, r: number): number;
  /** The gold line: the translation that writes itself in. */
  gold(u: number, r: number): number;
}

/** No writing at all (used before fonts load, and where there is no 2D canvas). */
export const NO_TEXT: PageText = { ink: () => 0, gold: () => 0 };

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

/** Where a line starts across the spread: the left page's margin, or just past the gutter. */
const START_U = { left: -0.74, right: 0.14 } as const;

/**
 * Draws `lines` once into an offscreen canvas sized for the canvas box they will be
 * shown in (`box` in CSS pixels), and returns the two coverage masks. The mask is
 * `round(1.12·width)` × `round(0.42·height)` pixels and the font scales with the box
 * height, so the letters stay crisp at any window size: rebuild it when the box
 * resizes. The font must already be loaded (`document.fonts.load(font, text)`, with the
 * text so the vietnamese subset loads too), otherwise
 * the canvas falls back to another face. Ink is drawn in the red channel and gold in
 * green. Returns `NO_TEXT` when there is no 2D context (jsdom) or the box is empty.
 */
export function rasterizePageText(lines: PageLine[], box: { width: number; height: number }): PageText {
  const MW = Math.round(1.12 * box.width);
  const MH = Math.round(0.5 * 0.84 * box.height);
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

  const X = (u: number) => ((u + 1) / 2) * MW;
  const Y = (r: number) => (r / RMAX) * MH;
  c.textBaseline = 'alphabetic';
  c.font = `600 ${Math.round((25 * box.height) / 440)}px "Cormorant Garamond"`;
  for (const line of lines) {
    // Channel masks, not colours shown on screen: red is ink, green is gold.
    c.fillStyle = line.gold ? '#0f0' : '#f00';
    c.fillText(line.text, X(START_U[line.side]), Y(0.12 + line.row * 0.09));
  }
  const px = c.getImageData(0, 0, MW, MH).data;
  const ink = new Float32Array(MW * MH);
  const gold = new Float32Array(MW * MH);
  for (let i = 0; i < MW * MH; i++) {
    const alpha = px[i * 4 + 3] / 255;
    ink[i] = (px[i * 4] / 255) * alpha;
    gold[i] = (px[i * 4 + 1] / 255) * alpha;
  }
  const sample = (arr: Float32Array, u: number, r: number): number => {
    if (r < 0 || r >= RMAX || u < -1 || u >= 1) return 0;
    return arr[Math.floor((r / RMAX) * MH) * MW + Math.floor(((u + 1) / 2) * MW)] ?? 0;
  };
  return { ink: (u, r) => sample(ink, u, r), gold: (u, r) => sample(gold, u, r) };
}
