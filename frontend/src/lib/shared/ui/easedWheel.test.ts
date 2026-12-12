import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { easeWheel } from './easedWheel';

let frames: FrameRequestCallback[] = [];
let reduced = false;

function flush(n: number) {
  for (let i = 0; i < n; i++) {
    const due = frames;
    frames = [];
    for (const cb of due) cb(performance.now());
  }
}

/** A scroll box jsdom can hold: its sizes are fixed, its scrollTop a plain number. */
function box(scrollHeight: number, clientHeight: number, scrollTop = 0): HTMLElement {
  const el = document.createElement('div');
  let top = scrollTop;
  Object.defineProperty(el, 'scrollHeight', { configurable: true, value: scrollHeight });
  Object.defineProperty(el, 'clientHeight', { configurable: true, value: clientHeight });
  Object.defineProperty(el, 'scrollTop', {
    configurable: true,
    get: () => top,
    set: (v: number) => (top = v),
  });
  document.body.appendChild(el);
  return el;
}

/** A wheel event; `wheelDeltaY` is the legacy field jsdom does not set itself. */
function wheel(el: Element, init: WheelEventInit & { wheelDeltaY?: number }): WheelEvent {
  const { wheelDeltaY, ...rest } = init;
  const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...rest });
  if (wheelDeltaY !== undefined) Object.defineProperty(e, 'wheelDeltaY', { value: wheelDeltaY });
  el.dispatchEvent(e);
  return e;
}

beforeEach(() => {
  frames = [];
  reduced = false;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('easedWheel', () => {
  it('glides a mouse notch', () => {
    const el = box(2000, 500);
    const detach = easeWheel(el);
    const e = wheel(el, { deltaY: 100, deltaMode: 0, wheelDeltaY: -120 });
    expect(e.defaultPrevented).toBe(true);
    flush(1);
    expect(el.scrollTop).toBeGreaterThan(0);
    expect(el.scrollTop).toBeLessThan(100);
    flush(60);
    expect(el.scrollTop).toBe(100);
    detach();
  });

  it('counts lines as 40 px', () => {
    const el = box(2000, 500);
    easeWheel(el);
    wheel(el, { deltaY: 3, deltaMode: 1 });
    flush(80);
    expect(el.scrollTop).toBe(120);
  });

  it('leaves a fast touchpad swipe alone', () => {
    const el = box(2000, 500);
    easeWheel(el);
    const e = wheel(el, { deltaY: 80, deltaMode: 0, wheelDeltaY: -96 });
    expect(e.defaultPrevented).toBe(false);
    flush(10);
    expect(el.scrollTop).toBe(0);
  });

  it('eases a mouse notch of three when the wheel reports 360 units', () => {
    const el = box(2000, 500);
    easeWheel(el);
    expect(wheel(el, { deltaY: 300, deltaMode: 0, wheelDeltaY: -360 }).defaultPrevented).toBe(true);
  });

  it('without wheelDeltaY, takes 50 px or more for a notch', () => {
    const el = box(2000, 500);
    easeWheel(el);
    expect(wheel(el, { deltaY: 49, deltaMode: 0 }).defaultPrevented).toBe(false);
    expect(wheel(el, { deltaY: 50, deltaMode: 0 }).defaultPrevented).toBe(true);
  });

  it('leaves trackpads alone', () => {
    const el = box(2000, 500);
    easeWheel(el);
    const e = wheel(el, { deltaY: 12, deltaMode: 0 });
    expect(e.defaultPrevented).toBe(false);
    flush(10);
    expect(el.scrollTop).toBe(0);
  });

  it('leaves Ctrl+wheel alone', () => {
    const el = box(2000, 500);
    easeWheel(el);
    const e = wheel(el, { deltaY: 100, deltaMode: 0, ctrlKey: true });
    expect(e.defaultPrevented).toBe(false);
    flush(10);
    expect(el.scrollTop).toBe(0);
  });

  it('leaves sideways wheels alone', () => {
    const el = box(2000, 500);
    easeWheel(el);
    const e = wheel(el, { deltaX: 120, deltaY: 60, deltaMode: 0 });
    expect(e.defaultPrevented).toBe(false);
  });

  it('leaves the wheel alone under reduced motion', () => {
    reduced = true;
    const el = box(2000, 500);
    easeWheel(el);
    const e = wheel(el, { deltaY: 100, deltaMode: 0 });
    expect(e.defaultPrevented).toBe(false);
    flush(10);
    expect(el.scrollTop).toBe(0);
  });

  it('clamps at the end', () => {
    const el = box(2000, 500, 1490);
    easeWheel(el);
    wheel(el, { deltaY: 100, deltaMode: 0 });
    flush(80);
    expect(el.scrollTop).toBe(1500);
  });

  it('starts from where something else scrolled to', () => {
    const el = box(2000, 500);
    easeWheel(el);
    wheel(el, { deltaY: 100, deltaMode: 0 });
    flush(80);
    el.scrollTop = 800; // a scrollIntoView, the keyboard, the scroll bar
    wheel(el, { deltaY: 100, deltaMode: 0 });
    flush(80);
    expect(el.scrollTop).toBe(900);
  });

  it('stops a glide when something else scrolls mid-way', () => {
    const el = box(2000, 500);
    easeWheel(el);
    wheel(el, { deltaY: 400, deltaMode: 0 });
    flush(2);
    el.scrollTop = 0; // a navigation resets the box
    flush(60);
    expect(el.scrollTop).toBe(0);
  });

  it('leaves a wheel over an open modal dialog alone', () => {
    const el = box(2000, 500);
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    const inside = document.createElement('p');
    dialog.appendChild(inside);
    el.appendChild(dialog);
    easeWheel(el);
    expect(wheel(inside, { deltaY: 100, deltaMode: 0, wheelDeltaY: -120 }).defaultPrevented).toBe(false);
    flush(10);
    expect(el.scrollTop).toBe(0);
    dialog.removeAttribute('open');
    expect(wheel(inside, { deltaY: 100, deltaMode: 0, wheelDeltaY: -120 }).defaultPrevented).toBe(true);
  });

  it('lets an inner scroll box that can still scroll take the wheel', () => {
    const el = box(2000, 500);
    const inner = document.createElement('div');
    inner.style.overflowY = 'auto';
    let innerTop = 0;
    Object.defineProperty(inner, 'scrollHeight', { value: 1000 });
    Object.defineProperty(inner, 'clientHeight', { value: 300 });
    Object.defineProperty(inner, 'scrollTop', { get: () => innerTop, set: (v: number) => (innerTop = v) });
    el.appendChild(inner);
    easeWheel(el);
    expect(wheel(inner, { deltaY: 100, deltaMode: 0 }).defaultPrevented).toBe(false);
    innerTop = 700; // at its end: the page takes over
    expect(wheel(inner, { deltaY: 100, deltaMode: 0 }).defaultPrevented).toBe(true);
  });

  it('detaches', () => {
    const el = box(2000, 500);
    easeWheel(el)();
    expect(wheel(el, { deltaY: 100, deltaMode: 0 }).defaultPrevented).toBe(false);
  });
});
