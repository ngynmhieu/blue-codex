/**
 * Covers and uncovers a canvas with night cells through the Bayer pattern
 * (`coverAmount`). The page transition and a game's tabs both use it.
 */
import { cellLayout } from './cells';
import { readPalette } from './palette';
import { coverAmount } from './threshold';

const CELL_PX = 4;

export interface Wipe {
  /** Moves the cover to `to` (0 open, 1 covered); false when a newer move took over. */
  move(to: number): Promise<boolean>;
  /** Fully covered at once. */
  cover(): void;
  /** The box changed size: measure again, and draw again if anything shows. */
  resize(): void;
  /** Ends whatever runs. */
  stop(): void;
}

/** `box` is the area in CSS pixels; `back()` makes the cells come from the right edge. */
export function wipe(canvas: HTMLCanvasElement, halfMs: number, box: () => { width: number; height: number }, back = () => false): Wipe {
  let progress = 0;
  let token = 0;
  let image: ImageData | null = null;

  function size() {
    const { width, height } = box();
    const c = cellLayout(width, height, window.devicePixelRatio || 1, CELL_PX, 'cover');
    canvas.width = c.w;
    canvas.height = c.h;
    canvas.style.width = `${c.cssW}px`;
    canvas.style.height = `${c.cssH}px`;
    image = c.w && c.h ? (canvas.getContext('2d')?.createImageData(c.w, c.h) ?? null) : null;
  }

  function paint() {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (!image) size();
    if (!image) return;
    const [r, g, b] = readPalette('night')[0];
    const { width: w, height: h, data: px } = image;
    const mirrored = back();
    let i = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        px[i] = r;
        px[i + 1] = g;
        px[i + 2] = b;
        px[i + 3] = coverAmount(progress, mirrored ? w - 1 - x : x, y, w) ? 255 : 0;
        i += 4;
      }
    }
    ctx.putImageData(image, 0, 0);
  }

  return {
    move(to) {
      // An older move sees the new token in its next frame, and says it was overtaken.
      const mine = ++token;
      const from = progress;
      const ms = halfMs * Math.abs(to - from);
      const t0 = performance.now();
      return new Promise((resolve) => {
        const step = () => {
          if (mine !== token) return resolve(false);
          const k = ms === 0 ? 1 : Math.min(1, (performance.now() - t0) / ms);
          progress = from + (to - from) * k;
          paint();
          if (k < 1) requestAnimationFrame(step);
          else resolve(true);
        };
        step();
      });
    },
    cover() {
      token++;
      progress = 1;
      paint();
    },
    resize() {
      image = null;
      if (progress) paint();
    },
    stop() {
      token++;
    },
  };
}
