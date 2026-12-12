/**
 * The shared animation loop of the live dither art. Every DitherCanvas registers a
 * Drawable here; one requestAnimationFrame loop draws them all, at most 30 times a
 * second, and only the ones that are on screen. The loop idles (requests no more
 * frames) when no visible drawable needs a draw; `wake()` starts it again, and the
 * canvas calls it whenever something may have changed (pointer, focus, becoming
 * visible, resize, a new scene).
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

/** True when the entry should be drawn on the next frame. */
const needsDraw = (e: Entry, still: boolean): boolean =>
  e.d.visible && (!e.drawnOnce || (!still && e.d.animated));

function frame(): void {
  handle = null;
  if (entries.size === 0) return;
  const now = performance.now();
  const still = reducedMotion();
  if (now - lastDraw >= FRAME_MS) {
    lastDraw = now;
    for (const e of [...entries]) {
      if (!needsDraw(e, still)) continue;
      e.drawnOnce = true;
      e.d.draw(now / 1000);
    }
  }
  // Idle when nothing on screen needs another draw; wake() restarts the loop.
  for (const e of entries) {
    if (needsDraw(e, still)) {
      handle = requestAnimationFrame(frame);
      return;
    }
  }
}

/** Starts the loop if it is idle. Cheap; call it whenever a drawable may need a draw. */
export function wake(): void {
  if (handle === null && entries.size > 0) handle = requestAnimationFrame(frame);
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
