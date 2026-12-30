import { describe, expect, test } from 'vitest';
import { nightStage } from './nightStage';

describe('nightStage', () => {
  test('a small window: cells of 2, the picture at 43 % and the comet left of it', () => {
    expect(nightStage(960, 556, 1)).toEqual({ cellPx: 2, cell: 2, w: 480, h: 278, left: 207, head: { x: 177, y: 58 } });
  });

  test('a large window: the picture keeps its own width and the comet stops at (262, 70)', () => {
    expect(nightStage(2560, 1352, 1)).toEqual({ cellPx: 4, cell: 4, w: 640, h: 338, left: 306, head: { x: 262, y: 70 } });
  });

  test('the cell grows with the height in device pixels', () => {
    expect(nightStage(1700, 849, 1)).toMatchObject({ cellPx: 2, w: 850, h: 425 });
    expect(nightStage(3840, 2116, 1).cellPx).toBe(6);
  });

  test('at 150 % scaling the cell is whole device pixels, and a fraction of CSS pixels', () => {
    const s = nightStage(1707, 897, 1.5);
    expect(s.cellPx).toBe(4);
    expect(s.cell).toBe(4 / 1.5);
  });
});
