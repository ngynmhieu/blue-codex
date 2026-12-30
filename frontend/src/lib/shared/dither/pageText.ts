/**
 * Letters drawn by the browser into an offscreen canvas and sampled per dither cell:
 * how much of a cell's coverage counts as ink.
 */
import { smooth } from './scenes/math';

/**
 * A mask pixel's coverage (0..1) as ink: under 0.2 (a glyph's faint antialiased edge)
 * is none, from 0.6 it is full, smooth between. A stroke thinner than a cell still
 * covers its cell by about half, so it keeps one solid cell instead of breaking into
 * dots.
 */
export function coverageToInk(coverage: number): number {
  return smooth(0.2, 0.6, coverage);
}
