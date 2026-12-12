/**
 * The Blue Codex logo: a closed codex seen at an angle. A lapis cover with a gold serif
 * "B" on it, a gold page block on the right and a short lapis ribbon inside the block.
 * The shapes are kept in a 64-unit box (the chosen SVG mockup) and rasterised into a
 * part map: which part each cell of a square grid shows. The `codexLogo` scene turns
 * the part map into brightness. See frontend/docs/dithering_guidelines.md, "The logo".
 */

type Point = readonly [number, number];

/** The front cover, in the 64-unit box. */
export const LOGO_COVER: Point[] = [[10, 14], [42, 5], [42, 51], [10, 60]];
/** The page block, seen past the cover's right edge. */
export const LOGO_EDGE: Point[] = [[42, 5], [54, 10], [54, 55], [42, 51]];
/** The short ribbon inside the page block, with a notched end. */
export const LOGO_RIBBON: Point[] = [[46, 6.7], [50, 8.3], [50, 31], [48, 28.4], [46, 30.3]];
/**
 * The letter: a "B" centred on x 26 with its baseline at y 50.5, sheared up to the
 * cover's slope. 41 px, not the mockup's 32: the approved look was rendered in
 * Georgia (its font request was blocked), and Cormorant's B is smaller at the same
 * size, so 41 px gives the approved letter (about 24 units wide, 26 tall).
 */
export const LOGO_LETTER = {
  text: 'B',
  x: 26,
  y: 50.5,
  font: '600 41px "Cormorant Garamond"',
  /** Canvas `transform(a, b, c, d, e, f)`, the SVG `matrix(1 -0.281 0 1 0 0)`. */
  matrix: [1, -0.281, 0, 1, 0, 0] as const,
};

/** What a cell shows: 0 nothing, 1 cover, 2 page block, 3 ribbon, 4 letter. */
export type LogoPart = 0 | 1 | 2 | 3 | 4;

/** A square part map, `size` cells a side. */
export interface LogoParts {
  size: number;
  /** The part at cell (col, row); 0 outside the grid. */
  at(col: number, row: number): LogoPart;
}

/** Supersampling per cell side: each cell votes over 8 × 8 samples. */
const SS = 8;

const empty = (size: number): LogoParts => ({ size, at: () => 0 });

/**
 * Draws the logo into an offscreen canvas `size·8` pixels square, each part in its own
 * key colour (cover red, page block green, ribbon blue, letter yellow, painted in that
 * order so later parts lie on top), and gives each cell the part most of its 64 samples
 * show (a sample under half alpha counts as nothing). The B uses the bundled Cormorant
 * Garamond 600: load that font first (`document.fonts.load`), or the letter falls back
 * to another face. Returns an all-0 map when there is no 2D context (jsdom) or `size`
 * is not positive.
 */
export function rasterizeLogoParts(size: number): LogoParts {
  const g = Math.floor(size);
  if (g <= 0 || typeof document === 'undefined') return empty(Math.max(0, g));
  const S = g * SS;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  let c: CanvasRenderingContext2D | null = null;
  try {
    c = canvas.getContext('2d');
  } catch {
    c = null;
  }
  if (!c) return empty(g);

  const k = S / 64;
  c.scale(k, k);
  const poly = (pts: Point[], key: string) => {
    c!.beginPath();
    pts.forEach(([x, y], i) => (i ? c!.lineTo(x, y) : c!.moveTo(x, y)));
    c!.closePath();
    c!.fillStyle = key;
    c!.fill();
  };
  // Key colours, never shown: they only tell the parts apart.
  poly(LOGO_COVER, '#f00');
  poly(LOGO_EDGE, '#0f0');
  poly(LOGO_RIBBON, '#00f');
  c.transform(...LOGO_LETTER.matrix);
  c.font = LOGO_LETTER.font;
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#ff0';
  c.fillText(LOGO_LETTER.text, LOGO_LETTER.x, LOGO_LETTER.y);

  const d = c.getImageData(0, 0, S, S).data;
  const out = new Uint8Array(g * g);
  const cnt = [0, 0, 0, 0, 0];
  for (let cy = 0; cy < g; cy++)
    for (let cx = 0; cx < g; cx++) {
      cnt.fill(0);
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const o = ((cy * SS + sy) * S + cx * SS + sx) * 4;
          if (d[o + 3] < 128) {
            cnt[0]++;
            continue;
          }
          const r = d[o] > 128;
          const gr = d[o + 1] > 128;
          const b = d[o + 2] > 128;
          cnt[r && gr ? 4 : r ? 1 : gr ? 2 : b ? 3 : 0]++;
        }
      let best = 0;
      for (let p = 1; p < 5; p++) if (cnt[p] > cnt[best]) best = p;
      out[cy * g + cx] = best;
    }
  return {
    size: g,
    at: (col, row) =>
      col < 0 || row < 0 || col >= g || row >= g ? 0 : (out[row * g + col] as LogoPart),
  };
}
