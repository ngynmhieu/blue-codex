import { render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import DitherCanvas from './DitherCanvas.svelte';
import type { Scene } from './scenes';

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
});
