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

  test('an empty box has no cells', () => {
    expect(cellLayout(0, 0, 2, 4)).toEqual({ w: 0, h: 0, cssW: 0, cssH: 0 });
  });
});
