import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { wipe } from './wipe';

/** Alpha of every cell of the last picture, row by row. */
let drawn: number[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: (image: ImageData) => (drawn = [...image.data].filter((_, i) => i % 4 === 3)),
  } as never);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const box = () => ({ width: 320, height: 32 });
const share = (from: number, to: number) => {
  const w = drawn.length / 8;
  const cells = drawn.filter((_, i) => i % w >= from * w && i % w < to * w);
  return cells.filter(Boolean).length / cells.length;
};

describe('wipe', () => {
  it('covers everything, then opens everything', async () => {
    const cells = wipe(document.createElement('canvas'), 100, box);
    const covered = cells.move(1);
    vi.advanceTimersByTime(200);
    expect(await covered).toBe(true);
    expect(share(0, 1)).toBe(1);
    const open = cells.move(0);
    vi.advanceTimersByTime(200);
    expect(await open).toBe(true);
    expect(share(0, 1)).toBe(0);
  });

  it('comes from the left, or from the right when going back', () => {
    wipe(document.createElement('canvas'), 100, box).move(1);
    vi.advanceTimersByTime(50);
    expect(share(0, 0.25)).toBeGreaterThan(share(0.75, 1));
    wipe(document.createElement('canvas'), 100, box, () => true).move(1);
    vi.advanceTimersByTime(50);
    expect(share(0, 0.25)).toBeLessThan(share(0.75, 1));
  });

  it('gives way to a newer move', async () => {
    const cells = wipe(document.createElement('canvas'), 100, box);
    const first = cells.move(1);
    vi.advanceTimersByTime(30);
    const second = cells.move(1);
    vi.advanceTimersByTime(200);
    expect(await first).toBe(false);
    expect(await second).toBe(true);
  });
});
