import { g2 } from './math';
import type { Scene } from './types';

/** A bobbing gem on a transparent ground; the pointer light glints on its facets. */
export const gem: Scene = (x, y, t, light, a) => {
  const cx = 0.5 + (light.x - 0.5) * 0.08;
  const cy = 0.52 + Math.sin(t * 0.9) * 0.03;
  const d = (Math.abs(x - cx) * a) / 0.2 + Math.abs(y - cy) / 0.36;
  if (d > 1) return -1;
  const facet = (x < cx ? 0.62 : 0.5) + (y < cy ? 0.12 : -0.05);
  return d < 0.22 ? 1.08 : facet + 0.15 * g2((x - light.x) * a, y - light.y, 0.05);
};
