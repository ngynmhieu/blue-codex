/**
 * The painter: takes a page of the app and draws it as a picture, one pixel per dither
 * cell, so that it can bend with the paper. It asks the browser where every line of words
 * stands and writes it there again with the same font, so the drawn words lie exactly
 * under the sharp ones. See frontend/docs/paper_guidelines.md.
 */

/** Brightness of blank paper, 0..255: just under where the dither turns to gold. */
export const PAPER = 127;

/** A page as a picture: for each cell two bytes, the paper with its art, and the same with the words. */
export interface PagePicture {
  w: number;
  h: number;
  data: Uint8Array;
}

/** A part of a page, in cells. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Draws in grey, 0 (dark) to 255 (gold), into a box of `w` × `h` cells. */
export type DrawArt = (g: CanvasRenderingContext2D, w: number, h: number) => void;

/** One line of words as it stands on the page, in CSS pixels from the page's corner. */
export interface Line {
  text: string;
  x: number;
  top: number;
  height: number;
  /** From `top` down to the line that the letters stand on. */
  ascent: number;
  font: string;
  /** Brightness of the ink, 0..1, from the CSS variable `--tone`. */
  tone: number;
}

/** The words are written this much larger than the cells, then made smaller. */
const FINE = 4;
/** Room around a line for letters that reach out of it, in CSS pixels. */
const MARGIN = 4;

export const grey = (v: number): string => `rgb(${v} ${v} ${v})`;

let ruler: CanvasRenderingContext2D | null | undefined;
/** Measured at the size on the screen, where the browser rounds it. */
function ascent({ fontWeight, fontSize, fontFamily }: CSSStyleDeclaration): number {
  ruler ??= document.createElement('canvas').getContext('2d');
  if (!ruler) return 0;
  const scaling = window.devicePixelRatio || 1;
  ruler.font = `${fontWeight} ${parseFloat(fontSize) * scaling}px ${fontFamily}`;
  return ruler.measureText('x').fontBoundingBoxAscent / scaling;
}

/** Every line of words on the page, in the order of the page. Words inside `[data-unpainted]` are left out. */
export function readLines(page: HTMLElement): Line[] {
  const { left, top } = page.getBoundingClientRect();
  const lines: Line[] = [];
  const scaling = window.devicePixelRatio || 1;
  const walk = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const text = node.nodeValue ?? '';
    const parent = node.parentElement;
    if (!parent || !text.trim() || parent.closest('[data-unpainted]')) continue;
    const style = getComputedStyle(parent);
    const font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const tone = Number(style.getPropertyValue('--tone')) || 0;
    let line: Line | null = null;
    for (let i = 0; i < text.length; i++) {
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const r = range.getClientRects()[0];
      // Where a line breaks, the space takes no room.
      const blank = /\s/.test(text[i]);
      if (blank && !r?.width) continue;
      if (r && (!line || Math.abs(r.top - top - line.top) > r.height / 2)) {
        if (blank) continue;
        // The browser puts the letters on a whole pixel of the screen.
        const up = ascent(style);
        const stands = Math.round((r.top + up) * scaling) / scaling;
        line = { text: '', x: r.left - left, top: r.top - top, height: r.height, ascent: stands - r.top, font, tone };
        lines.push(line);
      }
      if (line) line.text += blank ? ' ' : text[i];
    }
  }
  return lines;
}

/** Where a box of the page is, in whole cells. */
export function cellsOf(page: HTMLElement, el: HTMLElement, cell: number): Box {
  const { left, top } = page.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const at = (v: number) => Math.round(v / cell);
  return { x: at(r.left - left), y: at(r.top - top), w: at(r.width), h: at(r.height) };
}

const meet = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** The part of `box` that is on a page of `w` × `h` cells. */
function within(box: Box, w: number, h: number): Box {
  const x = Math.max(0, box.x);
  const y = Math.max(0, box.y);
  return { x, y, w: Math.min(w, box.x + box.w) - x, h: Math.min(h, box.y + box.h) - y };
}

export interface Painter {
  readonly picture: PagePicture;
  /** Paints the page, or only what lies in `only`; returns the part that was painted. */
  paint(lines: Line[], arts: { box: Box; draw: DrawArt }[], only?: Box): Box;
}

/** A painter for a page of `w` × `h` cells of `cell` CSS pixels. Null where nothing can be drawn (tests). */
export function createPainter(w: number, h: number, cell: number): Painter | null {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = w && h ? canvas.getContext('2d', { willReadFrequently: true }) : null;
  if (!g) return null;
  const picture = { w, h, data: new Uint8Array(w * h * 2) };

  /** Copies the red of what is drawn into the first (0) or second (1) byte of the cells. */
  const keep = (box: Box, byte: 0 | 1) => {
    const px = g.getImageData(box.x, box.y, box.w, box.h).data;
    for (let y = 0; y < box.h; y++) {
      let to = ((box.y + y) * w + box.x) * 2 + byte;
      let from = y * box.w * 4;
      for (let x = 0; x < box.w; x++, to += 2, from += 4) picture.data[to] = px[from];
    }
  };

  const sheet = document.createElement('canvas');
  const pen = sheet.getContext('2d');
  /**
   * Writes one line on the page. Straight onto the page the browser would move it to whole
   * cells, so it is written large on a sheet of its own, which is then laid on the exact place.
   */
  function write(line: Line) {
    if (!pen) return;
    const fine = FINE / cell;
    pen.font = line.font;
    const { width } = pen.measureText(line.text);
    sheet.width = Math.ceil((width + 2 * MARGIN) * fine);
    sheet.height = Math.ceil(line.height * fine);
    // Setting the size put everything back.
    pen.scale(fine, fine);
    pen.font = line.font;
    pen.fillStyle = grey(Math.round(line.tone * 255));
    const down = Math.round(line.ascent * fine) / fine;
    pen.fillText(line.text, MARGIN, down);
    g!.imageSmoothingQuality = 'high';
    g!.drawImage(sheet, (line.x - MARGIN) / cell, (line.top + line.ascent - down) / cell, sheet.width / FINE, sheet.height / FINE);
  }

  return {
    picture,
    paint(lines, arts, only) {
      const box = within(only ?? { x: 0, y: 0, w, h }, w, h);
      if (box.w <= 0 || box.h <= 0) return { x: 0, y: 0, w: 0, h: 0 };
      g.save();
      g.beginPath();
      g.rect(box.x, box.y, box.w, box.h);
      g.clip();
      g.fillStyle = grey(PAPER);
      g.fillRect(box.x, box.y, box.w, box.h);
      for (const art of arts) {
        if (!meet(art.box, box)) continue;
        g.save();
        g.translate(art.box.x, art.box.y);
        art.draw(g, art.box.w, art.box.h);
        g.restore();
      }
      keep(box, 0);
      for (const line of lines) {
        const reach = { x: 0, y: line.top / cell - 1, w, h: line.height / cell + 2 };
        if (meet(reach, box)) write(line);
      }
      g.restore();
      keep(box, 1);
      return box;
    },
  };
}

const waiting: (() => void)[] = [];
let handle = 0;
function next() {
  handle = 0;
  waiting.shift()?.();
  if (waiting.length) handle = requestAnimationFrame(next);
}

/** Runs `paint` soon, one page for each frame, so that a new spread does not stop a page in motion. */
export function soon(paint: () => void): void {
  waiting.push(paint);
  handle ||= requestAnimationFrame(next);
}
