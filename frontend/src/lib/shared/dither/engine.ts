/**
 * The shared animation loop of the live dither art. Every DitherCanvas registers a
 * Drawable here; one requestAnimationFrame loop draws them all, at most 30 times a
 * second, and only the ones that are on screen.
 */

export interface Drawable {
  /** On screen (set by the canvas's IntersectionObserver). Hidden ones are skipped. */
  visible: boolean;
  /** Needs redrawing every frame. A non-animated drawable is drawn once. */
  animated: boolean;
  /** Paints one frame; `t` is the time in seconds. */
  draw(t: number): void;
}

/** Minimum gap between two frames: 30 fps. */
const FRAME_MS = 33;

interface Entry {
  d: Drawable;
  drawnOnce: boolean;
}

const entries = new Set<Entry>();
let handle: number | null = null;
let lastDraw = 0;

/** True when the user asked the system to reduce motion. */
export function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function frame(): void {
  handle = null;
  if (entries.size === 0) return;
  const now = performance.now();
  if (now - lastDraw >= FRAME_MS) {
    lastDraw = now;
    const still = reducedMotion();
    for (const e of [...entries]) {
      if (!e.d.visible) continue;
      if (e.drawnOnce && (still || !e.d.animated)) continue;
      e.drawnOnce = true;
      e.d.draw(now / 1000);
    }
  }
  handle = requestAnimationFrame(frame);
}

/** Adds a drawable and starts the loop if it is not running. Returns the unregister function. */
export function register(d: Drawable): () => void {
  const e: Entry = { d, drawnOnce: false };
  entries.add(e);
  if (handle === null) {
    lastDraw = performance.now();
    handle = requestAnimationFrame(frame);
  }
  return () => {
    entries.delete(e);
    if (entries.size === 0 && handle !== null) {
      cancelAnimationFrame(handle);
      handle = null;
    }
  };
}
