import { describe, expect, test } from 'vitest';
import { cellLayout } from './cells';

describe('cellLayout', () => {
  test('cells are whole device pixels at 150 % scale', () => {
    const c = cellLayout(400, 300, 1.5, 3); // 600×450 device px
    expect(c).toEqual({ w: 200, h: 150, cssW: 400, cssH: 300 });
    const d = cellLayout(401, 300, 1.25, 4); // 501.25 device px wide
    expect(d.w).toBe(125);
    expect(d.cssW * 1.25).toBeCloseTo(d.w * 4); // canvas css size = w·cellPx/dpr
  });

  test("'cover' rounds the count up so the cells reach every edge", () => {
    const d = cellLayout(401, 301, 1.25, 4); // 501.25 × 376.25 device px
    const c = cellLayout(401, 301, 1.25, 4, 'cover');
    expect(c.w).toBe(126);
    expect(c.h).toBe(95);
    expect(c.cssW).toBeGreaterThanOrEqual(401);
    expect(c.cssH).toBeGreaterThanOrEqual(301);
    expect(d.cssW).toBeLessThan(401);
  });

  test('one and two device pixels a cell (the logo at small sizes)', () => {
    expect(cellLayout(22, 22, 1, 1)).toEqual({ w: 22, h: 22, cssW: 22, cssH: 22 });
    const c = cellLayout(22, 22, 1.25, 1); // 27.5 device px
    expect(c.w).toBe(27);
    expect(c.cssW * 1.25).toBeCloseTo(27);
    expect(cellLayout(128, 128, 1, 2)).toEqual({ w: 64, h: 64, cssW: 128, cssH: 128 });
    const d = cellLayout(128, 128, 1.5, 2); // 192 device px
    expect(d).toEqual({ w: 96, h: 96, cssW: 128, cssH: 128 });
  });

  test('a cell may be any whole number of device pixels', () => {
    expect(cellLayout(1200, 600, 1, 6)).toEqual({ w: 200, h: 100, cssW: 1200, cssH: 600 });
    expect(cellLayout(101, 51, 1, 5, 'cover')).toEqual({ w: 21, h: 11, cssW: 105, cssH: 55 });
  });

  test('an empty box has no cells', () => {
    expect(cellLayout(0, 0, 2, 4)).toEqual({ w: 0, h: 0, cssW: 0, cssH: 0 });
  });
});
