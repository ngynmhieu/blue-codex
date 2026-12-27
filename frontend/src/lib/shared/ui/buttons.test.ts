import { describe, expect, it } from 'vitest';
import { CELLS, CONSOLE, cells, console, door, gear, screen, speech } from './buttons';

const count = (tones: Int8Array, tone: number) => tones.filter((t) => t === tone).length;

describe('the pictures of the buttons', () => {
  it('have a dark edge around them, so a bright scene does not swallow them', () => {
    for (const picture of [door, gear, speech, screen(false), screen(true)]) {
      const tones = cells(picture, 0);
      const at = (x: number, y: number) => (x < 0 || y < 0 || x >= CELLS.w || y >= CELLS.h ? -1 : tones[y * CELLS.w + x]);
      for (let y = 0; y < CELLS.h; y++)
        for (let x = 0; x < CELLS.w; x++)
          if (at(x, y) > 0 && x > 0 && x < CELLS.w - 1 && y > 0 && y < CELLS.h - 1)
            expect([at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)]).not.toContain(-1);
    }
  });

  it('fill with gold when they are lit', () => {
    for (const picture of [door, gear, speech, screen(false)]) expect(count(cells(picture, 1), 2)).toBeGreaterThan(count(cells(picture, 0), 2) + 30);
  });

  it('click the controllers onto the console and light its screen', () => {
    const at = (lit: number) => cells(console, lit, CONSOLE, false);
    /** Columns with nothing in them, between the first and the last with something. */
    const gaps = (tones: Int8Array) => {
      const used = Array.from({ length: CONSOLE.w }, (_, x) => Array.from({ length: CONSOLE.h }, (_, y) => tones[y * CONSOLE.w + x]).some((t) => t >= 0));
      return used.slice(used.indexOf(true), used.lastIndexOf(true)).filter((u) => !u).length;
    };
    expect(gaps(at(0))).toBe(4);
    expect(gaps(at(1))).toBe(0);
    expect(count(at(0), 1)).toBe(0);
    expect(count(at(1), 1)).toBeGreaterThan(50);
  });

  it('grow the screen, and shrink it again in full screen', () => {
    const size = (full: boolean, lit: number) => cells(screen(full), lit).filter((t) => t >= 0).length;
    expect(size(false, 1)).toBeGreaterThan(size(false, 0));
    expect(size(true, 1)).toBeLessThan(size(true, 0));
  });
});
