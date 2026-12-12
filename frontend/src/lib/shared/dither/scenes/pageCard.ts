import { g2 } from './math';
import type { Scene } from './types';

/*
 * Geometry is laid out on the reference card of 90×120 cells (a cover, 3:4), so the
 * numbers below are cells. X and Y are the continuous cell coordinates of the point:
 * at a cell centre they are that cell's whole index, which matches the mockup exactly.
 */
const W = 90;
const H = 120;
/** Every value stays below 0.5, so no cell can turn gold: the card has no gold. */
const CAP = 0.49;

/** Brightness of the upright page at cell (X, Y), or null outside it. */
function onePage(X: number, Y: number): number | null {
  if (X < 12 || X > 78) return null;
  const k = (X - 12) / 66; // 0 at the bound edge, 1 at the outer edge
  const top = 10 + 1.5 * Math.sin(Math.PI * k);
  const bot = 110 - 1 * Math.sin(Math.PI * k);
  if (Y < top || Y > bot) return null;
  // The page edges stacked behind, on the right: alternate light and dark rows.
  if (X >= 77) return Math.round(Y) % 2 ? 0.3 : 0.14;
  // Paper, with a shadow where it is bound and a slight curl.
  return Math.min(CAP, 0.46 - 0.3 * Math.exp((-k * k) / 0.006) + 0.03 * Math.sin(Math.PI * k));
}

/**
 * The "Add a game" card: one upright blank page (bound edge left, stacked page edges
 * right, the bottom-right corner folded over) on the dark, with a bold + drawn as ink in its centre,
 * four cells thick at the reference size. Never above 0.49, so it has no gold. The
 * Lantern lights the page and grows the + arms by two cells as `light.on` rises.
 */
export const pageCard: Scene = (x, y, _t, light, a) => {
  const X = x * W - 0.5;
  const Y = y * H - 0.5;
  const page = onePage(X, Y);
  if (page === null) return 0; // no shelf: a faint band here reads as a row of dots

  // The turned corner: d grows towards the bottom-right corner.
  const d = X - 60 + (Y - 92);
  if (d > 18) return 0; // folded away, the dark shows through
  if (Math.abs(d - 18) < 1) return 0.05; // the fold's shadow line
  if (d > 9) return CAP - (0.2 * (d - 9)) / 9; // the back of the flap, darker towards the fold

  const glow = light.on * 0.1 * g2((x - light.x) * a, y - light.y, 0.05);
  // The +, measured in reference cells of height (aspect-corrected, so it stays square).
  const px = (x - 46 / W) * a * H;
  const py = (y - 59 / H) * H;
  const arm = 14 + 2 * light.on;
  if ((Math.abs(px) < 2 && Math.abs(py) <= arm) || (Math.abs(py) < 2 && Math.abs(px) <= arm)) return 0;
  return Math.min(CAP, page + glow);
};
