/**
 * The same open book as a picture that stands still, drawn without the graphics card: for
 * a computer that has no WebGL2, and while the graphics card is lost. The pages are the
 * same; the night has only its stars.
 */
import { BAYER8, readPalette, rnd, smooth, tone } from '$lib/shared/dither';
import type { PagePicture } from '$lib/shared/paper';
import { bookShape, type Area } from './layout';
import { pageKey, type Pages } from './stage';

const STARS_TO = 0.4;

/** The top edge of the paper, curled as in shaders.ts: `u` from the gutter 0 to the outer edge 1. */
const curl = (u: number, half: number) => ((38 * u - 85 * Math.sin(Math.PI * u)) * half) / 1060;

/** The brightness of the paper at a place on it: the shadows of the gutter and of the outer edge. */
const shade = (u: number, v: number) =>
  (1 - 0.62 * Math.exp((-u * u) / 0.0045)) *
  (1 - 0.22 * smooth(0.9, 1, u)) *
  (1 - 0.5 * smooth(0.985, 1, u)) *
  (1 - 0.35 * (1 - smooth(0, 0.05, v)));

/** Draws the spread `n`. `sharp`: its words lie above, so the picture leaves them out. */
export function drawStill(canvas: HTMLCanvasElement, area: Area, pages: Pages, n: number, sharp: boolean): void {
  const { cell } = area;
  const w = Math.ceil(area.width / cell);
  const h = Math.ceil(area.height / cell);
  canvas.width = w;
  canvas.height = h;
  canvas.style.width = `${w * cell}px`;
  canvas.style.height = `${h * cell}px`;
  const g = w && h ? canvas.getContext('2d') : null;
  if (!g) return;
  const image = g.createImageData(w, h);
  const colours = readPalette('night');
  const book = bookShape(area, n === 0 ? 0 : 1);
  const sides: Record<'L' | 'R', PagePicture | undefined> = { L: pages.get(pageKey(n, 'L')), R: pages.get(pageKey(n, 'R')) };

  const light = new Float32Array(w * h);
  for (let i = 0; i < 90; i++) {
    const x = Math.floor(rnd(i) * w);
    const y = Math.floor(rnd(i + 100) * h * STARS_TO);
    for (const [dx, dy, v] of [[0, 0, 0.45], [1, 0, 0.2], [0, 1, 0.2]]) if (x + dx < w) light[(y + dy) * w + x + dx] = v;
  }
  for (let x = 0; x < w; x++) {
    const across = ((x + 0.5) * cell - book.middle) / book.half;
    const u = Math.abs(across);
    if (u > 1) continue;
    const page = sides[across < 0 ? 'L' : 'R'];
    const px = page && Math.min(page.w - 1, Math.floor((across < 0 ? 1 - u : u) * page.w));
    const lift = curl(u, book.half);
    for (let y = Math.max(0, Math.ceil((book.top + lift) / cell)); y < h; y++) {
      const v = Math.max(0, ((y + 0.5) * cell - book.top) / book.height);
      if (v >= 1) break;
      const L = page && px !== undefined ? page.data[(Math.floor(v * page.h) * page.w + px) * 2 + (sharp ? 0 : 1)] / 255 : 0.498;
      const d = shade(u, v);
      light[y * w + x] = L < 0.51 ? L * d : d > 0.6 ? L : 0.49 * d;
    }
  }
  for (let i = 0; i < light.length; i++) {
    const c = colours[tone(light[i], BAYER8[Math.floor(i / w) % 8][(i % w) % 8])];
    image.data.set([c[0], c[1], c[2], 255], i * 4);
  }
  g.putImageData(image, 0, 0);
}
