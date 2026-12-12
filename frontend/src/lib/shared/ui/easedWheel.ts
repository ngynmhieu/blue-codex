/**
 * The eased mouse wheel. A mouse notch on `el` does not jump: the box glides a
 * sixth of the way to the wheel's target each frame until it is there. Only a mouse
 * notch is eased (see `isMouseNotch`); touchpads and hi-res wheels, Ctrl+wheel
 * (zoom), sideways wheels and reduced motion pass through to the browser untouched,
 * and so does a wheel over an open modal dialog or over an inner scroll box that
 * can still scroll that way.
 *
 * The position is kept as a float of its own (the browser rounds `scrollTop`) and
 * re-read from `scrollTop` whenever the glide is idle, so a scroll made by anything
 * else (keyboard, scroll bar, a navigation) is where the next notch starts. A glide
 * that finds the box moved under it stops.
 */

/** Share of the remaining distance covered each frame. */
export const EASE = 0.16;
/** Without `wheelDeltaY`, pixel deltas below this are not taken for a mouse notch. */
const NOTCH_PX = 50;
/** A classic mouse notch is 120 legacy wheel units. */
const NOTCH_UNITS = 120;
/** Pixels per line when the wheel reports lines (`deltaMode === 1`). */
const LINE_PX = 40;

function reduced(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * True for a classic mouse-wheel notch: a line-mode wheel, or a pixel-mode one whose
 * legacy `wheelDeltaY` is a nonzero multiple of 120 (touchpads and hi-res wheels give
 * other values). Where `wheelDeltaY` is missing, a pixel delta of 50 or more counts.
 */
export function isMouseNotch(e: WheelEvent): boolean {
  if (e.deltaMode !== 0) return true;
  const legacy = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY;
  if (typeof legacy === 'number') return legacy !== 0 && legacy % NOTCH_UNITS === 0;
  return Math.abs(e.deltaY) >= NOTCH_PX;
}

/** True when an element between `from` and `root` can still scroll by `dy` itself. */
function innerScrollerTakes(from: EventTarget | null, root: HTMLElement, dy: number): boolean {
  for (let n = from instanceof Element ? from : null; n && n !== root; n = n.parentElement) {
    if (n.scrollHeight <= n.clientHeight) continue;
    const oy = getComputedStyle(n).overflowY;
    if (oy !== 'auto' && oy !== 'scroll') continue;
    const max = n.scrollHeight - n.clientHeight;
    if (dy < 0 ? n.scrollTop > 0 : n.scrollTop < max - 0.5) return true;
  }
  return false;
}

/** Eases mouse-wheel scrolling of `el`; returns a function that detaches it. */
export function easeWheel(el: HTMLElement): () => void {
  let raf = 0;
  let pos = 0;
  let target = 0;

  const max = () => Math.max(0, el.scrollHeight - el.clientHeight);

  const step = () => {
    // Something else moved the box mid-glide (a navigation, the scroll bar): stop here.
    if (Math.abs(el.scrollTop - pos) > 2) {
      raf = 0;
      return;
    }
    const d = target - pos;
    if (Math.abs(d) < 0.5) {
      pos = target;
      el.scrollTop = target;
      raf = 0;
      return;
    }
    pos += d * EASE;
    el.scrollTop = pos;
    raf = requestAnimationFrame(step);
  };

  const onWheel = (e: WheelEvent) => {
    if (reduced() || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    if (!isMouseNotch(e)) return;
    if (e.target instanceof Element && e.target.closest('dialog[open]')) return;
    const dy =
      e.deltaMode === 1 ? e.deltaY * LINE_PX : e.deltaMode === 2 ? e.deltaY * el.clientHeight : e.deltaY;
    if (innerScrollerTakes(e.target, el, dy)) return;
    e.preventDefault();
    if (!raf) pos = target = el.scrollTop;
    target = Math.min(max(), Math.max(0, target + dy));
    if (!raf) raf = requestAnimationFrame(step);
  };

  el.addEventListener('wheel', onWheel, { passive: false });
  return () => {
    el.removeEventListener('wheel', onWheel);
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };
}
