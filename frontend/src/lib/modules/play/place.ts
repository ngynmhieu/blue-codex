// Where the subtitles go and which of them fit. Everything is measured on a
// layer of 1920×1080 that lies over the picture.
import type { Area } from './api';

export const LAYER = { width: 1920, height: 1080 };
export const ROW = 1.32;
const LARGEST = 36;
const SMALLEST = 24;
const BAND = { top: 962, bottom: 1074 };
/** Between the English and the subtitle. */
const GAP = 8;
const MOST_ROWS = 2;

export interface Line {
  bubble: number;
  older: boolean;
  /** How many rows it takes at a font size. */
  rows: (size: number) => number;
}

export interface Placed {
  /** The lines that are shown, oldest first. */
  bubbles: number[];
  size: number;
  top: number;
}

/** `english` is in picture pixels. English words are never covered. */
export function place(lines: Line[], english: Area[], picture: { width: number; height: number }): Placed {
  const scale = LAYER.height / (picture.height || LAYER.height);
  const lowest = Math.max(0, ...english.map((a) => a.bottom * scale).filter((y) => y > LAYER.height / 2));
  const top = Math.max(BAND.top, lowest + GAP);
  const room = BAND.bottom - top;

  function fit(some: Line[], size: number): Placed | null {
    const rows = some.reduce((sum, line) => sum + line.rows(size), 0);
    const height = rows * size * ROW;
    if (rows > MOST_ROWS || height > room) return null;
    return { bubbles: some.map((line) => line.bubble), size, top: top + (room - height) / 2 };
  }

  const all = lines.length ? fit(lines, LARGEST) : null;
  if (all) return all;
  // The older line goes first; smaller letters are the last step.
  const newest = lines.filter((line) => !line.older);
  for (let size = LARGEST; newest.length && size >= SMALLEST; size--) {
    const placed = fit(newest, size);
    if (placed) return placed;
  }
  return { bubbles: [], size: LARGEST, top };
}
