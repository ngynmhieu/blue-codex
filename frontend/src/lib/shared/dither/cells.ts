/**
 * Cell layout: how many dither cells fit a box, so every cell is a whole number
 * of device pixels and the pattern never turns to moiré at 125 % / 150 % scaling.
 */

export interface CellLayout {
  /** Cells across. */
  w: number;
  /** Cells down. */
  h: number;
  /** CSS width of the canvas: w · cellPx / dpr (device pixels, converted back). */
  cssW: number;
  /** CSS height of the canvas: h · cellPx / dpr. */
  cssH: number;
}

/**
 * Splits a CSS-pixel box into whole cells of `cellPx` device pixels. With `fit`
 * 'inside' (the default) the count is floored, so the canvas may be a hair smaller
 * than the box (never larger); with 'cover' it is rounded up, so the canvas reaches
 * every edge and may overhang by less than one cell (the page-transition overlay,
 * which clips it). The CSS size is the cell count converted back to CSS pixels.
 */
export function cellLayout(
  cssW: number,
  cssH: number,
  dpr: number,
  cellPx: 1 | 2 | 3 | 4,
  fit: 'inside' | 'cover' = 'inside',
): CellLayout {
  const round = fit === 'cover' ? Math.ceil : Math.floor;
  const w = Math.max(0, round((cssW * dpr) / cellPx));
  const h = Math.max(0, round((cssH * dpr) / cellPx));
  return { w, h, cssW: (w * cellPx) / dpr, cssH: (h * cellPx) / dpr };
}
