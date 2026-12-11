/** Small helpers shared by the scenes. */

/** A Gaussian bump: exp(-(dx² + dy²) / s). */
export const g2 = (dx: number, dy: number, s: number): number => Math.exp(-(dx * dx + dy * dy) / s);

/** A deterministic pseudo-random number in 0..1 from a seed. */
export const rnd = (s: number): number => {
  const x = Math.sin(s * 127.1) * 43758.5453;
  return x - Math.floor(x);
};
