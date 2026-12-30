import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Drawable } from './engine';

let now = 0;
let queued: (() => void) | null = null;

/** Moves the fake clock to `ms` and runs the one pending animation frame. */
function advanceTo(ms: number) {
  now = ms;
  const f = queued;
  queued = null;
  f?.();
}

function drawable(over: Partial<Drawable> = {}) {
  const draw = vi.fn();
  return { d: { visible: true, animated: true, draw, ...over } as Drawable, draw };
}

async function loadEngine(reduced = false) {
  vi.resetModules();
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
  return import('./engine');
}

beforeEach(() => {
  now = 0;
  queued = null;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
    queued = cb;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {
    queued = null;
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('engine', () => {
  test('draws visible drawables, skips hidden ones, caps at 30 fps', async () => {
    const { register } = await loadEngine();
    const a = drawable();
    const b = drawable({ visible: false });
    register(a.d);
    register(b.d);
    advanceTo(16);
    expect(a.draw).not.toHaveBeenCalled();
    advanceTo(34);
    expect(a.draw).toHaveBeenCalledTimes(1);
    expect(b.draw).not.toHaveBeenCalled();
    advanceTo(50); // 16 ms after the last draw: skipped
    expect(a.draw).toHaveBeenCalledTimes(1);
    advanceTo(70);
    expect(a.draw).toHaveBeenCalledTimes(2);
  });

  test('a non-animated drawable is drawn once; it is drawn when it becomes visible', async () => {
    const { register, wake } = await loadEngine();
    const a = drawable({ animated: false, visible: false });
    register(a.d);
    advanceTo(40);
    expect(a.draw).not.toHaveBeenCalled();
    a.d.visible = true;
    wake(); // the canvas's IntersectionObserver wakes the loop
    advanceTo(80);
    advanceTo(120);
    expect(a.draw).toHaveBeenCalledTimes(1);
  });

  test('with reduced motion, an animated drawable is drawn once and never again', async () => {
    const { register } = await loadEngine(true);
    const a = drawable();
    register(a.d);
    for (let ms = 40; ms <= 1000; ms += 40) advanceTo(ms);
    expect(a.draw).toHaveBeenCalledTimes(1);
  });

  test('unregister stops drawing; the loop stops when nothing is registered', async () => {
    const { register } = await loadEngine();
    const a = drawable();
    const off = register(a.d);
    advanceTo(40);
    expect(a.draw).toHaveBeenCalledTimes(1);
    off();
    expect(queued).toBeNull();
    advanceTo(100);
    expect(a.draw).toHaveBeenCalledTimes(1);
  });

  test('a settled, non-animated set stops requesting frames; wake() restarts it', async () => {
    const { register, wake } = await loadEngine();
    const a = drawable({ animated: false });
    register(a.d);
    advanceTo(40);
    expect(a.draw).toHaveBeenCalledTimes(1);
    expect(queued).toBeNull(); // idle: no frame requested
    a.d.animated = true;
    wake();
    expect(queued).not.toBeNull();
    advanceTo(80);
    expect(a.draw).toHaveBeenCalledTimes(2);
    a.d.animated = false;
    advanceTo(120);
    expect(queued).toBeNull();
  });

  test('a fast drawable is not held to 30 fps; the others still are', async () => {
    const { register } = await loadEngine();
    const page = drawable({ fast: true });
    const star = drawable();
    register(page.d);
    register(star.d);
    for (let ms = 16; ms <= 64; ms += 16) advanceTo(ms);
    expect(page.draw).toHaveBeenCalledTimes(4);
    expect(star.draw).toHaveBeenCalledTimes(1);
  });

  test('a dirty drawable is drawn once more, also with reduced motion', async () => {
    const { register, wake } = await loadEngine(true);
    const a = drawable();
    a.draw.mockImplementation(() => (a.d.dirty = false));
    register(a.d);
    advanceTo(40);
    a.d.dirty = true;
    wake();
    advanceTo(80);
    advanceTo(120);
    expect(a.draw).toHaveBeenCalledTimes(2);
    expect(queued).toBeNull();
  });
});
