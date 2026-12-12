import { g2, horizon, rnd } from './math';
import type { Scene } from './types';

/** A night sky of 46 twinkling stars over a black ground with a faint horizon band. */
export const stars: Scene = (x, y, t) => {
  let L = horizon(y);
  for (let i = 0; i < 46; i++) {
    const sx = rnd(i);
    const sy = rnd(i + 50);
    const tw = 0.6 + 0.5 * Math.sin(t * (1 + rnd(i + 9) * 2) + i);
    L = Math.max(L, tw * 1.02 * g2((x - sx) * 1.33, y - sy, 0.00018));
  }
  return L;
};
