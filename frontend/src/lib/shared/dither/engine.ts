/**
 * The shared animation loop of the live dither art. Every DitherCanvas registers a
 * Drawable here; one requestAnimationFrame loop draws them all, at most 30 times a
 * second (`fast` ones as often as the screen shows a picture), and only the ones that are on screen. The loop idles (requests no more
 * frames) when no visible drawable needs a draw; `wake()` starts it again, and the
 * canvas calls it whenever something may have changed (pointer, focus, becoming
 * visible, resize, a new scene).
 */

export interface Drawable {
  /** On screen (set by the canvas's IntersectionObserver). Hidden ones are skipped. */
  visible: boolean;
  /** Needs redrawing every frame. A non-animated drawable is drawn once. */
  animated: boolean;
  /** Something changed: draw it once more, also under reduced motion. `draw` sets it back. */
  dirty?: boolean;
  /** Large movement, like a page that turns: not held to 30 frames a second. */
  fast?: boolean;
  /** Paints one frame; `t` is the time in seconds. */
  draw(t: number): void;
}

/** Minimum gap between two frames: 30 fps. */
const FRAME_MS = 33;
/** The same for a `fast` drawable: 120 fps. */
const FAST_MS = 8;

interface Entry {
  d: Drawable;
  drawnOnce: boolean;
  last: number;
}

const entries = new Set<Entry>();
let handle: number | null = null;

/** True when the user asked the system to reduce motion. */
export function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** True when the entry should be drawn on the next frame. */
const needsDraw = (e: Entry, still: boolean): boolean =>
  e.d.visible && (!e.drawnOnce || e.d.dirty || (!still && e.d.animated));

function frame(): void {
  handle = null;
  if (entries.size === 0) return;
  const now = performance.now();
  const still = reducedMotion();
  for (const e of [...entries]) {
    if (!needsDraw(e, still) || now - e.last < (e.d.fast ? FAST_MS : FRAME_MS)) continue;
    e.drawnOnce = true;
    e.last = now;
    e.d.draw(now / 1000);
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
  const e: Entry = { d, drawnOnce: false, last: performance.now() };
  entries.add(e);
  wake();
  return () => {
    entries.delete(e);
    if (entries.size === 0 && handle !== null) {
      cancelAnimationFrame(handle);
      handle = null;
    }
  };
}
