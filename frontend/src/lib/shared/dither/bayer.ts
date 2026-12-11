/**
 * Ordered dither: the 8×8 Bayer matrix and the three-tone decision.
 * The rule is in frontend/docs/dithering_guidelines.md, section 2.
 */

/** The 2×2 seed: the rank of each cell in a block, in the order [[0, 2], [3, 1]]. */
const SEED: number[][] = [
  [0, 2],
  [3, 1],
];

/**
 * Doubles a Bayer rank matrix. Each cell m becomes a 2×2 block of ranks
 * [[4m, 4m+2], [4m+3, 4m+1]], so the size goes n → 2n.
 */
function double(m: number[][]): number[][] {
  const n = m.length;
  return Array.from({ length: 2 * n }, (_, y) =>
    Array.from(
      { length: 2 * n },
      (_, x) => 4 * m[y % n][x % n] + SEED[Math.floor(y / n)][Math.floor(x / n)],
    ),
  );
}

/** Builds the Bayer rank matrix of the given size (a power of 2). */
function bayerRanks(size: number): number[][] {
  let m = SEED;
  while (m.length < size) m = double(m);
  return m;
}

/** 8×8 ordered-dither thresholds in 0..1: each cell is (m + 0.5) / 64 for a rank m in 0..63. */
export const BAYER8: readonly number[][] = bayerRanks(8).map((row) =>
  row.map((m) => (m + 0.5) / 64),
);

/**
 * Picks one of the three tones for brightness `L` (0..1) at threshold `t` (0..1):
 * 0 = dark, 1 = lapis, 2 = gold. Below 0.5 it chooses dark or lapis by `2L > t`;
 * from 0.5 up it chooses lapis or gold by `2(L − 0.5) > t`.
 */
export function tone(L: number, t: number): 0 | 1 | 2 {
  if (L < 0.5) return 2 * L > t ? 1 : 0;
  return 2 * (L - 0.5) > t ? 2 : 1;
}
