import type { LogoParts } from '../logo';
import type { Scene } from './types';

/**
 * Brightness per part in the "strong" style: [dark, lit] for the cover, the page block
 * and the ribbon; the letter is always gold. The cover and ribbon top out below 0.5, so
 * they never reach the gold tone; the page block reaches gold only near the light.
 */
const COVER = [0.12, 0.49] as const;
const PAGES = [0.5, 1.08] as const;
const RIBBON = [0.16, 0.46] as const;
const LETTER = 1.08;
/** How far the light reaches, in canvas widths. */
const REACH = 1.25;

/**
 * The codex logo lit by the Lantern. Parts are sampled by position (the part at
 * `floor(x·size), floor(y·size)`), so the scene works at any canvas resolution and dpr.
 * The light sits at `(on·x, on·y)`: at rest (`on` 0) it is the top-left corner, so the
 * logo is bright top left and dark bottom right; the pointer moves it. Each part's
 * brightness runs from its dark end to its lit end with `max(0, 1 − dist/1.25)`.
 * Off the book the scene is transparent (−1).
 */
export function codexLogo(parts: LogoParts): Scene {
  const n = parts.size;
  return (x, y, _t, light) => {
    if (n <= 0) return -1;
    const col = Math.min(n - 1, Math.max(0, Math.floor(x * n)));
    const row = Math.min(n - 1, Math.max(0, Math.floor(y * n)));
    const p = parts.at(col, row);
    if (p === 0) return -1;
    if (p === 4) return LETTER;
    const lit = Math.max(0, 1 - Math.hypot(x - light.on * light.x, y - light.on * light.y) / REACH);
    const [a, b] = p === 1 ? COVER : p === 2 ? PAGES : RIBBON;
    return a + (b - a) * lit;
  };
}
