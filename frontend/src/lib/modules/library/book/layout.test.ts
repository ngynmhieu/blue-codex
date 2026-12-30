import { describe, expect, it } from 'vitest';
import { bookShape, opened } from './layout';

describe('bookShape', () => {
  it.each([
    [2560, 1396, 1],
    [1280, 760, 1],
    [960, 600, 1],
    [1463, 798, 1.75],
  ])('is as wide as a window of %i × %i, in whole cells', (width, height, scaling) => {
    const cell = 2 / scaling;
    const { middle, half, top, height: tall } = bookShape({ width, height, cell }, 1);
    for (const v of [middle, half, top, tall]) expect(v / cell).toBeCloseTo(Math.round(v / cell));
    expect(middle - half).toBeGreaterThan(15);
    expect(middle - half).toBeLessThan(width * 0.03);
    expect(top + tall).toBeGreaterThan(height);
  });

  it('is smaller and lower on the opening, and keeps its form', () => {
    const area = { width: 1280, height: 760, cell: 2 };
    const [shut, wide] = [bookShape(area, 0), bookShape(area, 1)];
    expect(shut.half).toBe(550);
    expect(shut.top).toBe(304);
    expect(shut.height / shut.half).toBeCloseTo(wide.height / wide.half);
  });
});

describe('opened', () => {
  it('rests with a page flat on either side', () => {
    expect(opened(0, 4)).toEqual({ spread: 0, open: 0, turn: 0 });
    expect(opened(1, 4)).toEqual({ spread: 1, open: 1, turn: 0 });
    expect(opened(3, 4)).toEqual({ spread: 2, open: 1, turn: 1 });
  });
  it('lets the book come up before its first page turns', () => {
    const { open, turn } = opened(0.4, 4);
    expect(open).toBeGreaterThan(0.6);
    expect(turn).toBe(0);
  });
});
