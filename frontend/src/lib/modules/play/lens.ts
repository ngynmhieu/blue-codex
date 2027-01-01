// Where the Vietnamese of a selected area goes. Everything is measured on the same
// 1920×1080 layer over the picture as the subtitles (place.ts).
import type { Area } from './api';
import { LAYER, ROW } from './place';

const LARGEST = 42;
const SMALLEST = 24;
const STEP = 2;
/** Beside a list. */
const BESIDE = { gap: 44, edge: 46, narrowest: 300 };
/** Under or above a paragraph. */
const STACK = { under: 28, above: 24, between: 12, narrowest: 700, widest: 1320, edge: 60 };
/** Over the area, when the whole picture is selected. */
const OVER = { top: 60, edge: 130, smallest: 18 };

/** One text and what stands for it. A message of ours has two rows and no English. */
export interface LensText {
  en: string;
  vi: string;
  /** On the layer. */
  area: Area;
  rows: number;
  heading: boolean;
}

export interface PlacedText {
  vi: string;
  heading: boolean;
  /** A message of ours, in English. */
  ours: boolean;
  left: number;
  top: number;
  width: number;
  size: number;
  align: 'left' | 'right';
}

/** Measures a text at a width and a letter size. */
type Height = (vi: string, width: number, size: number) => number;

const middle = (a: Area) => (a.top + a.bottom) / 2;
const sentence = (text: string) => /[.!?]["')”’]*$/.test(text);

/** `bottom` is where the picture ends. `over`: no side had room, so the texts stand on the area itself. */
export function placeTexts(texts: LensText[], area: Area, height: Height, bottom = LAYER.height): { texts: PlacedText[]; over: boolean } {
  const list = texts.length > 1 && texts.every((t) => t.rows === 1 && !t.heading && !sentence(t.en));
  const placed = (list && beside(texts, area, height, bottom)) || stacked(texts, area, height, bottom);
  return placed ? { texts: placed, over: false } : { texts: over(texts, height, bottom), over: true };
}

/** A list: each text at the height of its own English row. */
function beside(texts: LensText[], area: Area, height: Height, bottom: number): PlacedText[] | null {
  const right = LAYER.width - area.right >= area.left;
  const width = (right ? LAYER.width - area.right : area.left) - BESIDE.gap - BESIDE.edge;
  if (width < BESIDE.narrowest) return null;
  const rows: { vi: string; at: Area }[] = [];
  for (const { vi, area: at } of texts.toSorted((a, b) => middle(a.area) - middle(b.area) || a.area.left - b.area.left)) {
    const last = rows.at(-1);
    // Two columns: one line for both.
    if (last && middle(at) - middle(last.at) < (last.at.bottom - last.at.top) / 2) last.vi += ` · ${vi}`;
    else rows.push({ vi, at });
  }
  for (let size = LARGEST; size >= SMALLEST; size -= STEP) {
    const placed = rows.map(({ vi, at }): PlacedText => ({
      vi, heading: false, ours: false, left: right ? area.right + BESIDE.gap : BESIDE.edge, top: middle(at) - (size * ROW) / 2, width, size, align: right ? 'left' : 'right',
    }));
    const fits = placed.every((p, n) => p.top >= 0 && p.top + height(p.vi, width, size) <= (placed[n + 1]?.top ?? bottom));
    if (fits) return placed;
  }
  return null;
}

/** One under the other, from `top` on. */
function column(texts: LensText[], heights: number[], box: { left: number; top: number; width: number }, size: number, align: PlacedText['align'] = 'left'): PlacedText[] {
  let top = box.top;
  return texts.map(({ en, vi, heading }, n) => {
    const placed: PlacedText = { vi, heading, ours: !en, left: box.left, top, width: box.width, size, align };
    top += heights[n] + STACK.between;
    return placed;
  });
}

function measure(texts: LensText[], width: number, size: number, height: Height) {
  const heights = texts.map((t) => height(t.vi, width, size));
  return { heights, all: heights.reduce((sum, h) => sum + h, 0) + STACK.between * (texts.length - 1) };
}

function stacked(texts: LensText[], area: Area, height: Height, bottom: number): PlacedText[] | null {
  const width = Math.min(STACK.widest, Math.max(STACK.narrowest, area.right - area.left));
  const edge = LAYER.width - STACK.edge;
  const left = Math.min(edge - width, Math.max(STACK.edge, area.left));
  for (let size = LARGEST; size >= SMALLEST; size -= STEP) {
    const { heights, all } = measure(texts, width, size, height);
    const under = area.bottom + STACK.under;
    const above = area.top - STACK.above - all;
    // Near the right edge the box begins far from a small area, so single rows end where the area ends.
    const atRight = left < area.left && heights.every((h) => h < 1.5 * size * ROW);
    const side = atRight ? { left: Math.min(edge, area.right) - width, width } : { left, width };
    const align = atRight ? 'right' : 'left';
    if (under + all <= bottom) return column(texts, heights, { ...side, top: under }, size, align);
    if (above >= 0) return column(texts, heights, { ...side, top: above }, size, align);
  }
  return null;
}

function over(texts: LensText[], height: Height, bottom: number): PlacedText[] {
  const width = LAYER.width - 2 * OVER.edge;
  for (let size = LARGEST; ; size -= STEP) {
    const { heights, all } = measure(texts, width, size, height);
    if (size <= OVER.smallest || OVER.top + all <= bottom) return column(texts, heights, { left: OVER.edge, top: OVER.top, width }, size);
  }
}
