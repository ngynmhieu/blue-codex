/** Small helpers shared by the scenes. */

/** A Gaussian bump: exp(-(dx² + dy²) / s). */
export const g2 = (dx: number, dy: number, s: number): number => Math.exp(-(dx * dx + dy * dy) / s);

/** 0 below `a`, 1 above `b`, smooth between. */
export const smooth = (a: number, b: number, v: number): number => {
  const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/**
 * The night ground: black (no lit cells) except a faint horizon band along the
 * bottom fifth. A base level above ~0.004 lights lapis cells in a regular Bayer
 * lattice, which reads as a dot grid, so the open sky is kept at 0.
 */
export const horizon = (y: number): number => 0.12 * smooth(0.8, 1, y);

/** A deterministic pseudo-random number in 0..1 from a seed. */
export const rnd = (s: number): number => {
  const x = Math.sin(s * 127.1) * 43758.5453;
  return x - Math.floor(x);
};
