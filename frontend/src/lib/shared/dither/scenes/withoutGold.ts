import type { Scene } from './types';

/**
 * The same scene kept out of the gold tone, for art that must not compete with the
 * screen's one gold thing (the Brief header cover). Brightness is scaled into 0..0.495,
 * below 0.5 where `tone` starts to pick gold, so the art keeps its shape in dark and
 * lapis. Transparent values (below 0) pass through.
 */
export const withoutGold =
  (scene: Scene): Scene =>
  (x, y, t, light, a) => {
    const v = scene(x, y, t, light, a);
    return v < 0 ? v : Math.min(v, 1.1) * 0.45;
  };
