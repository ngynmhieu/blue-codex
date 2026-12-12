/**
 * Poster to cover: crops a picture to 3:4 and turns it into a light map, the 240×320
 * brightness bytes a cover is stored as. The steps are in
 * frontend/docs/dithering_guidelines.md ("Poster covers").
 */

/** Width and height of a cover light map, in cells. */
export const COVER_W = 240;
export const COVER_H = 320;

/**
 * How a cover was made. The same shape as the library API's CoverSettings (declared
 * here because shared/ does not import from modules/).
 */
export interface CoverSettings {
  version: 1;
  /** Cell size on screen: fine = 3 px, bold = 4 px. */
  pixel: 'fine' | 'bold';
  /** Share of the cover allowed to turn gold, 0..0.2 (used when drawing, see lightmap.ts). */
  gold: number;
  /** Added after contrast, -0.5..0.5. */
  brightness: number;
  /** Stretch around mid grey, 0.5..2.5. */
  contrast: number;
  /** Edge detail (unsharp mask amount), 0..2. */
  detail: number;
}

export const DEFAULT_COVER: CoverSettings = {
  version: 1,
  pixel: 'fine',
  gold: 0.05,
  brightness: 0,
  contrast: 1.2,
  detail: 0.6,
};

/** Screen pixels per dither cell for a cover's pixel setting (DitherCanvas `cellPx`). */
export const coverCellPx = (pixel: CoverSettings['pixel']): 3 | 4 => (pixel === 'bold' ? 4 : 3);

/** Where to cut the poster: the centre in 0..1 of the source, and a zoom of 1 or more. */
export interface Crop {
  cx: number;
  cy: number;
  zoom: number;
}

/**
 * The crop box in source pixels. Zoom 1 is the largest 3:4 box that fits the source;
 * zoom z makes it z times smaller. The box is moved to stay inside the source.
 */
export function cropBox(iw: number, ih: number, crop: Crop): { sx: number; sy: number; sw: number; sh: number } {
  const zoom = Math.max(1, crop.zoom);
  const fitW = iw / ih > COVER_W / COVER_H ? (ih * COVER_W) / COVER_H : iw;
  const sw = fitW / zoom;
  const sh = (fitW * COVER_H) / COVER_W / zoom;
  const clamp = (v: number, hi: number) => Math.min(hi, Math.max(0, v));
  return { sx: clamp(crop.cx * iw - sw / 2, iw - sw), sy: clamp(crop.cy * ih - sh / 2, ih - sh), sw, sh };
}

/** The one 240×320 canvas cropTo draws into, made on first use (a crop drag calls it often). */
let cropCanvas: HTMLCanvasElement | null = null;

/** Draws the crop box of `img` (iw × ih) into a 240×320 canvas and returns its pixels. */
export function cropTo(img: CanvasImageSource, iw: number, ih: number, crop: Crop): ImageData {
  const { sx, sy, sw, sh } = cropBox(iw, ih, crop);
  if (!cropCanvas) {
    cropCanvas = document.createElement('canvas');
    cropCanvas.width = COVER_W;
    cropCanvas.height = COVER_H;
  }
  // The same canvas gives the same context; asking each time is cheap.
  const ctx = cropCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('This window cannot draw pictures (no 2D canvas).');
  ctx.clearRect?.(0, 0, COVER_W, COVER_H);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, COVER_W, COVER_H);
  return ctx.getImageData(0, 0, COVER_W, COVER_H);
}

/** The value at fraction `p` (0..1) of the sorted values. */
const percentile = (sorted: Float32Array, p: number) =>
  sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)))];

/**
 * 240×320 RGBA in, 76,800 light bytes out (0..255, row by row):
 * 1. greyscale, Rec. 709;
 * 2. 3×3 unsharp mask, `g + detail·(g − mean3x3)` (edge cells average their in-image neighbours);
 * 3. auto levels from the 2nd and 98th percentiles (a flat picture, range < 0.001, gets q = 0.5);
 * 4. `(q − 0.5)·contrast + 0.5 + brightness`, clamped to 0..1.
 * Gold is not applied here: it is the cover tone map, at draw time (lightmap.ts).
 */
export function toLightMap(rgba: Uint8ClampedArray | Uint8Array, s: CoverSettings): Uint8Array {
  const w = COVER_W;
  const h = COVER_H;
  const n = w * h;
  const g = new Float32Array(n);
  for (let i = 0; i < n; i++) g[i] = (0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2]) / 255;

  const sharp = new Float32Array(n);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let count = 0;
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const xx = x + k;
          const yy = y + j;
          if (xx >= 0 && yy >= 0 && xx < w && yy < h) {
            sum += g[yy * w + xx];
            count++;
          }
        }
      const v = g[y * w + x];
      sharp[y * w + x] = v + s.detail * (v - sum / count);
    }

  const sorted = Float32Array.from(sharp).sort();
  const lo = percentile(sorted, 0.02);
  const hi = percentile(sorted, 0.98);
  const range = hi - lo;
  // A flat picture has no range: it becomes a mid tone (q = 0.5), not black, and no NaN.
  const flat = range < 1e-3;

  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const q = flat ? 0.5 : (sharp[i] - lo) / range;
    const v = (q - 0.5) * s.contrast + 0.5 + s.brightness;
    out[i] = Math.round(Math.min(1, Math.max(0, v)) * 255);
  }
  return out;
}
