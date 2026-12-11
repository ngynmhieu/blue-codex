/**
 * The Threshold page transition: the screen is covered, then uncovered, through the
 * Bayer pattern itself, cell by cell, sweeping from the left edge to the right.
 */
import { BAYER8 } from './bayer';

/**
 * Whether the cell (x, y) of a `w`-cell-wide screen is covered at `progress` 0..1.
 * The threshold rises with progress and falls toward the right, so the left side
 * covers first. At 0 nothing is covered; at 1 everything is.
 */
export function coverAmount(progress: number, x: number, y: number, w: number): boolean {
  return BAYER8[y & 7][x & 7] < progress * 1.5 - (x / w) * 0.5;
}
