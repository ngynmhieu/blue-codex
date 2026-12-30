/**
 * The measures of the Library's night, one set for both layers that draw on it (the
 * stars with the cover, and the update's comet), so their cells line up in any window.
 */
import { cellLayout } from './cells';

export interface NightStage {
  /** A cell's side in device pixels: `cellPx` of DitherCanvas. */
  cellPx: number;
  /** A cell's side in CSS pixels. */
  cell: number;
  /** Cells across, the last one may overhang the box. */
  w: number;
  /** Cells down, likewise. */
  h: number;
  /** The first cell of the cover's picture. */
  left: number;
  /** Where the comet's head stands, in cells. */
  head: { x: number; y: number };
}

export function nightStage(cssW: number, cssH: number, dpr: number): NightStage {
  // About 278 to 425 cells down in any window.
  const cellPx = Math.max(2, Math.round((cssH * dpr) / 340));
  const { w, h } = cellLayout(cssW, cssH, dpr, cellPx, 'cover');
  // The cover (240×320) is drawn 1.32 times the page's height. It starts no further left
  // than 43 % of the width, which leaves the words their room in a tall window.
  const left = Math.max(Math.ceil(w - ((240 * h) / 320) * 1.32), Math.ceil(0.43 * w));
  const head = { x: Math.min(262, left - 30), y: Math.min(70, Math.round(0.207 * h)) };
  return { cellPx, cell: cellPx / dpr, w, h, left, head };
}
