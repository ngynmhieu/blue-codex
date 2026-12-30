import { render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import DitherCanvas from './DitherCanvas.svelte';
import type { Scene } from './scenes';
import { register, type Drawable } from './engine';

vi.mock('./engine', async (orig) => {
  const real = await orig<typeof import('./engine')>();
  return { ...real, register: vi.fn(real.register) };
});

interface Painted {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}
let painted: Painted[] = [];

beforeEach(() => {
  painted = [];
  document.documentElement.style.setProperty('--night-100', '#0e1530');
  document.documentElement.style.setProperty('--field-700', '#121c66');
  document.documentElement.style.setProperty('--lapis', '#7f8fd6');
  document.documentElement.style.setProperty('--gold', '#d9ae55');
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    putImageData: (img: Painted & { width: number; height: number }) =>
      painted.push({ w: img.width, h: img.height, data: img.data }),
  })) as never);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private cb: ResizeObserverCallback) {}
      observe(el: Element) {
        this.cb([{ target: el, contentRect: { width: 80, height: 40 } } as ResizeObserverEntry], this as never);
      }
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(private cb: IntersectionObserverCallback) {}
      observe(el: Element) {
        this.cb([{ target: el, isIntersecting: true } as IntersectionObserverEntry], this as never);
      }
      disconnect() {}
    },
  );
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const GOLD = [0xd9, 0xae, 0x55, 255];

describe('DitherCanvas', () => {
  test('paints the scene through the Bayer tones into one pixel per cell', () => {
    const scene: Scene = () => 1.2;
    render(DitherCanvas, { scene, cellPx: 4, ground: 'field' });
    expect(painted.length).toBeGreaterThan(0);
    const p = painted[painted.length - 1];
    expect(p.w * p.h * 4).toBe(p.data.length);
    expect(p.w).toBeGreaterThan(0);
    for (let i = 0; i < p.data.length; i += 4) expect([...p.data.slice(i, i + 4)]).toEqual(GOLD);
  });

  test('a scene value below 0 paints a transparent pixel', () => {
    render(DitherCanvas, { scene: () => -1 });
    const p = painted[painted.length - 1];
    for (let i = 0; i < p.data.length; i += 4) expect(p.data[i + 3]).toBe(0);
  });

  test('uses the dark tone of the ground for a black scene', () => {
    render(DitherCanvas, { scene: () => 0, ground: 'night' });
    const p = painted[painted.length - 1];
    expect([...p.data.slice(0, 4)]).toEqual([0x0e, 0x15, 0x30, 255]);
  });

  test('is aria-hidden without a label and role=img with one', () => {
    const a = render(DitherCanvas, { scene: () => 0.5 });
    expect(a.container.querySelector('canvas')?.getAttribute('aria-hidden')).toBe('true');
    expect(a.container.querySelector('canvas')?.hasAttribute('role')).toBe(false);
    a.unmount();
    const b = render(DitherCanvas, { scene: () => 0.5, label: 'An open book' });
    const c = b.container.querySelector('canvas')!;
    expect(c.getAttribute('role')).toBe('img');
    expect(c.getAttribute('aria-label')).toBe('An open book');
    expect(c.hasAttribute('aria-hidden')).toBe(false);
  });

  test('paints again at once when the scene changes, even if not animated', async () => {
    const r = render(DitherCanvas, { scene: () => 0, ground: 'field' });
    await r.rerender({ scene: () => 1.2 });
    const p = painted[painted.length - 1];
    expect([...p.data.slice(0, 4)]).toEqual(GOLD);
  });

  describe('layout', () => {
    const last = () => ({ w: painted[painted.length - 1].w, h: painted[painted.length - 1].h });
    /** The listeners of the resolution queries, by query. */
    let watched: Map<string, () => void>;

    beforeEach(() => {
      watched = new Map();
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(private cb: ResizeObserverCallback) {}
          observe(el: Element) {
            this.cb([{ target: el, contentRect: { width: 101, height: 51 } } as ResizeObserverEntry], this as never);
          }
          disconnect() {}
        },
      );
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: false,
        addEventListener: (_: string, l: () => void) => watched.set(query, l),
        removeEventListener: () => watched.delete(query),
      }));
    });

    afterEach(() => Object.defineProperty(window, 'devicePixelRatio', { value: 1, configurable: true }));

    test("keeps the cells inside the box unless the fit is 'cover'", () => {
      const a = render(DitherCanvas, { scene: () => 0, cellPx: 4 });
      expect(last()).toEqual({ w: 25, h: 12 });
      a.unmount();
      render(DitherCanvas, { scene: () => 0, cellPx: 4, fit: 'cover' });
      expect(last()).toEqual({ w: 26, h: 13 });
    });

    test('lays out again when the cell or the fit changes, without a resize', async () => {
      const r = render(DitherCanvas, { scene: () => 0, cellPx: 4, fit: 'cover' });
      await r.rerender({ cellPx: 2 });
      expect(last()).toEqual({ w: 51, h: 26 });
      expect(r.container.querySelector('canvas')!.style.width).toBe('102px');
      await r.rerender({ fit: 'inside' });
      expect(last()).toEqual({ w: 50, h: 25 });
    });

    test('paints the new scene on the new cells when both change at once', async () => {
      const r = render(DitherCanvas, { scene: () => 0, cellPx: 4, fit: 'cover' });
      await r.rerender({ scene: () => 1.2, cellPx: 2 });
      const p = painted[painted.length - 1];
      expect(last()).toEqual({ w: 51, h: 26 });
      expect([...p.data.slice(0, 4)]).toEqual(GOLD);
      expect([...p.data.slice(-4)]).toEqual(GOLD);
    });

    test('lays out again each time the display scaling changes', () => {
      const r = render(DitherCanvas, { scene: () => 0, cellPx: 4, fit: 'cover' });
      expect([...watched.keys()]).toEqual(['(resolution: 1dppx)']);
      Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true });
      watched.get('(resolution: 1dppx)')!();
      expect(last()).toEqual({ w: 51, h: 26 });
      expect([...watched.keys()]).toEqual(['(resolution: 2dppx)']);
      r.unmount();
      expect(watched.size).toBe(0);
    });
  });

  describe('animated reporting', () => {
    let frame: (() => void) | null;
    let clock: number;

    beforeEach(() => {
      frame = null;
      clock = 0;
      vi.mocked(register).mockClear();
      vi.spyOn(performance, 'now').mockImplementation(() => clock);
      vi.stubGlobal('requestAnimationFrame', (cb: () => void) => ((frame = cb), 1));
      vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({
        left: 0, top: 0, width: 100, height: 50, right: 100, bottom: 50, x: 0, y: 0, toJSON: () => ({}),
      });
    });

    const drawable = (): Drawable => vi.mocked(register).mock.calls[0][0];

    test('a lantern canvas is animated after a pointer move and settles after pointerleave', () => {
      const { container } = render(DitherCanvas, { scene: () => 0.5, lantern: true });
      const parent = container.querySelector('canvas')!.parentElement!;
      const d = drawable();
      expect(d.animated).toBe(false);
      parent.dispatchEvent(new MouseEvent('pointermove', { clientX: 90, clientY: 10 }));
      expect(d.animated).toBe(true);
      for (let i = 0; i < 10; i++) d.draw(i / 30);
      parent.dispatchEvent(new MouseEvent('pointerleave'));
      expect(d.animated).toBe(true); // still easing out
      for (let i = 0; i < 200; i++) d.draw(i / 30);
      expect(d.animated).toBe(false);
    });

    test('the lantern light drifts back to the centre after pointerleave', () => {
      let seen = { x: 0, y: 0, on: 0 };
      const scene: Scene = (_x, _y, _t, light) => ((seen = { ...light }), 0.2);
      const { container } = render(DitherCanvas, { scene, lantern: true });
      const parent = container.querySelector('canvas')!.parentElement!;
      const d = drawable();
      parent.dispatchEvent(new MouseEvent('pointermove', { clientX: 90, clientY: 10 }));
      for (let i = 0; i < 60; i++) d.draw(i / 30);
      expect(seen.x).toBeGreaterThan(0.8);
      parent.dispatchEvent(new MouseEvent('pointerleave'));
      for (let i = 0; i < 200; i++) d.draw(i / 30);
      expect(seen.x).toBeCloseTo(0.5, 2);
      expect(seen.y).toBeCloseTo(0.5, 2);
    });

    test('keyboard focus on the link around the art turns the lantern on', () => {
      const link = document.createElement('a');
      link.href = '#';
      const box = document.createElement('div');
      link.appendChild(box);
      document.body.appendChild(link);
      render(DitherCanvas, { target: box, props: { scene: () => 0.5, lantern: true } });
      const d = drawable();
      expect(d.animated).toBe(false);
      link.focus();
      expect(d.animated).toBe(true);
      link.remove();
    });

    test('focus on a code-only focus target around the art (tabindex -1) does not light it', () => {
      // The app's scroll box is focused after every navigation; that is not the user aiming at the art.
      const scroller = document.createElement('div');
      scroller.tabIndex = -1;
      const box = document.createElement('div');
      scroller.appendChild(box);
      document.body.appendChild(scroller);
      render(DitherCanvas, { target: box, props: { scene: () => 0.5, lantern: true } });
      const d = drawable();
      scroller.focus();
      expect(d.animated).toBe(false);
      scroller.remove();
    });

    test('a canvas with neither lantern nor animated is drawn once by the loop', () => {
      render(DitherCanvas, { scene: () => 0.5 });
      expect(drawable().animated).toBe(false);
      const run = (ms: number) => {
        clock = ms;
        const f = frame;
        frame = null;
        f?.();
      };
      run(40);
      const after = painted.length;
      for (let ms = 80; ms <= 800; ms += 40) run(ms);
      expect(painted.length).toBe(after);
      expect(after).toBeGreaterThan(0);
    });

    test('an animated canvas keeps drawing', () => {
      render(DitherCanvas, { scene: () => 0.5, animated: true });
      expect(drawable().animated).toBe(true);
    });
  });
});
