import { afterEach, describe, expect, it, vi } from 'vitest';
import { frame, plus, reach, stamp } from './stamp';

/** Remembers what is drawn, with the colour that was set. */
function pen() {
  const done: { what: string; args: number[]; colour: string; alpha: number }[] = [];
  const g = { fillStyle: '', strokeStyle: '', globalAlpha: 1 } as Record<string, unknown>;
  for (const what of ['fillRect', 'strokeRect', 'drawImage'])
    g[what] = (...args: unknown[]) =>
      done.push({ what, args: args.filter((a) => typeof a === 'number'), colour: String(what === 'strokeRect' ? g.strokeStyle : g.fillStyle), alpha: Number(g.globalAlpha) });
  for (const what of ['beginPath', 'moveTo', 'arc', 'fill']) g[what] = () => {};
  return { g: g as unknown as CanvasRenderingContext2D, done, images: () => done.filter((d) => d.what === 'drawImage') };
}
const picture = { quiet: {} as HTMLCanvasElement, gold: {} as HTMLCanvasElement, bold: false };
const room = reach(2);
const [w, h] = [90 + 2 * room, 120 + 2 * room];

afterEach(() => vi.restoreAllMocks());

describe('stamp', () => {
  it('lies still without its gold', () => {
    const { g, done, images } = pen();
    stamp(picture, room, 0)(g, w, h);
    expect(images()).toHaveLength(1);
    expect(done[0].args).toEqual([room - 2, room - 2, 94, 124]);
  });

  it('lifted, is larger, stays in its box, and has its gold', () => {
    const { g, done, images } = pen();
    stamp(picture, room, 1)(g, w, h);
    expect(images().map((d) => d.alpha)).toEqual([1, 1]);
    const [x, y, width, height] = done[0].args;
    expect(width).toBeGreaterThan(94);
    expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
    expect(x + width).toBeLessThanOrEqual(w);
    expect(y + height).toBeLessThanOrEqual(h);
    // More up than down, but never onto the name above: 11 px lie between.
    expect((room - 2 - y) * 2 + 4).toBeLessThanOrEqual(12);
  });

  it('with reduced motion only lights up', () => {
    const { g, done, images } = pen();
    stamp(picture, room, 1, false)(g, w, h);
    expect(done[0].args).toEqual([room - 2, room - 2, 94, 124]);
    expect(images()).toHaveLength(2);
  });

  it('is blank until its picture is there', () => {
    const { g, images } = pen();
    stamp(null, room, 1)(g, w, h);
    expect(images()).toHaveLength(0);
  });
});

it('the plus is faint while a game is added', () => {
  const [ready, busy, empty] = [pen(), pen(), pen()];
  plus(room, 0, false)(ready.g, w, h);
  plus(room, 0, true)(busy.g, w, h);
  frame(room)(empty.g, w, h);
  expect(busy.done[0].colour).not.toBe(ready.done[0].colour);
  expect(busy.done[0].colour).toBe(empty.done[0].colour);
});
