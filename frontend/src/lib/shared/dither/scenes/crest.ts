import { g2 } from './math';
import type { Scene } from './types';

/** A shield with a quartered cross and a pulsing gold diamond, under faint rays. */
export const crest: Scene = (x, y, t, _light, a) => {
  let L = 0.12 + 0.3 * g2((x - 0.5) * a, y - 0.42, 0.09);
  const ang = Math.atan2(x - 0.5, 0.95 - y);
  L += 0.06 * Math.pow(0.5 + 0.5 * Math.cos(ang * 30), 10);
  const sx = (x - 0.5) / 0.3;
  const sy = (y - 0.3) / 0.42;
  if (sy > 0 && sy < 1 && Math.abs(sx) < (sy < 0.55 ? 1 : Math.sqrt(Math.max(0, 1 - ((sy - 0.55) / 0.45) ** 2)))) {
    L = (x < 0.5 ? 0.66 : 0.55) - 0.25 * (Math.abs(sx) > 0.86 || sy < 0.05 ? 1 : 0);
    if (Math.abs(x - 0.5) < 0.012 || Math.abs(y - 0.52) < 0.009) L = 0.36;
  }
  const d = Math.abs(x - 0.5) / 0.07 + (Math.abs(y - 0.52) / 0.075) * (1 - 0.06 * Math.sin(t * 2));
  if (d < 1) L = 1.08;
  return L;
};
