/**
 * The eased mouse wheel. A mouse notch on `el` does not jump: the box glides a
 * sixth of the way to the wheel's target each frame until it is there. Trackpads
 * (small pixel deltas, already smooth), Ctrl+wheel (zoom), sideways wheels and
 * reduced motion pass through to the browser untouched, and so does a wheel over
 * an inner scroll box that can still scroll that way.
 *
 * The position is kept as a float of its own (the browser rounds `scrollTop`) and
 * re-read from `scrollTop` whenever the glide is idle, so a scroll made by anything
 * else (keyboard, scroll bar, a navigation) is where the next notch starts. A glide
 * that finds the box moved under it stops.
 */

/** Share of the remaining distance covered each frame. */
export const EASE = 0.16;
/** Pixel deltas below this are a trackpad's, not a mouse notch. */
const TRACKPAD_PX = 50;
/** Pixels per line when the wheel reports lines (`deltaMode === 1`). */
const LINE_PX = 40;

function reduced(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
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
    if (e.deltaMode === 0 && Math.abs(e.deltaY) < TRACKPAD_PX) return;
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
