import { describe, expect, it } from 'vitest';
import { album, bookShape, firstOn, gridFor, opened, spreadOf, spreadsFor } from './layout';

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

describe('the stamps', () => {
  const page = (width: number, height: number, cell = 2) => bookShape({ width, height, cell }, 1);
  const big = page(2560, 1396);

  it.each([
    [2560, 1396, 1, [2, 1], [3, 2], [4, 3]],
    [1280, 760, 1, [2, 1], [3, 2], [3, 2]],
    [960, 600, 1, [2, 1], [2, 2], [2, 2]],
    [1463, 798, 1.75, [2, 1], [3, 2], [3, 2]],
  ])('fit a window of %i × %i at %f', (width, height, scaling, few, some, many) => {
    const at = page(width, height, 2 / scaling);
    const [a, b, c, d, e] = [4, 5, 12, 13, 300].map((n) => Object.values(gridFor(n, at)));
    expect([a, b, c, d, e]).toEqual([few, some, some, many, many]);
  });

  it.each([[0, 1], [1, 1], [3, 1], [11, 1], [23, 1], [24, 2], [25, 2], [300, 13]])('%i games take %i spreads', (games, spreads) => {
    expect(spreadsFor(games + 1, gridFor(games + 1, big))).toBe(1 + spreads);
  });

  it('knows which stamp is on which page', () => {
    const grid = { cols: 4, rows: 3 };
    expect([firstOn(1, 'L', grid), firstOn(1, 'R', grid), firstOn(2, 'L', grid)]).toEqual([0, 12, 24]);
    expect([0, 23, 24].map((n) => spreadOf(n, grid))).toEqual([1, 1, 2]);
  });

  it.each([[2560, 1396, 1], [1280, 760, 1], [960, 600, 1], [1463, 798, 1.75]])(
    'stand apart in whole cells in a window of %i × %i at %f, with room for the names',
    (width, height, scaling) => {
      const cell = 2 / scaling;
      const at = page(width, height, cell);
      for (const things of [4, 12, 99]) {
        const grid = gridFor(things, at);
        const { places, head } = album(at, grid, cell, [22, 40]);
        expect(places).toHaveLength(grid.cols * grid.rows);
        for (const p of places) for (const v of Object.values(p)) expect(v / cell).toBeCloseTo(Math.round(v / cell));
        expect(places[0].y).toBeGreaterThan(head.y + head.size);
        const last = places[places.length - 1];
        expect(last.x + last.w).toBeLessThan(at.half);
        // Inside the window, its name too.
        expect(at.top + last.y + last.h + 13 + 24).toBeLessThan(height);
        if (grid.rows > 1) expect(places[grid.cols].y - places[0].y - places[0].h).toBeGreaterThan(44);
        expect(places[1].x - places[0].x - places[0].w).toBeGreaterThan(10);
      }
    },
  );
});
