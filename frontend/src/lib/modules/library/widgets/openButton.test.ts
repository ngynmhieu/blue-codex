import { fireEvent, render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cells } from '$lib/shared/ui/buttons';
import OpenButton from './OpenButton.svelte';
import { ROOM, openPlate, plateSize } from './openButton';

const PLATE = { w: 45, h: 19 };
const CANVAS = { w: PLATE.w + 2 * ROOM, h: PLATE.h + 2 * ROOM };

/** The tone at every cell, as DitherIcon asks for it: −1 nothing, 0 night, 1 lapis, 2 gold. */
function drawn(lit: number, down = false) {
  const tones = cells(openPlate(PLATE, down), lit, CANVAS, false);
  return (x: number, y: number) => tones[y * CANVAS.w + x];
}
/** How many cells outside the plate are of this tone. */
function ring(lit: number, tone: number) {
  const at = drawn(lit);
  let n = 0;
  for (let y = 0; y < CANVAS.h; y++)
    for (let x = 0; x < CANVAS.w; x++) {
      const outside = x < ROOM || y < ROOM || x >= ROOM + PLATE.w || y >= ROOM + PLATE.h;
      if (outside && at(x, y) === tone) n++;
    }
  return n;
}
const MIDDLE = Math.floor(CANVAS.w / 2);
// The word is 33 × 16 cells in the middle of the plate; this is the left stroke of its "O".
const O = { x: ROOM + 6, y: ROOM + 2 + 5 };

describe('plateSize', () => {
  it('is about as large in CSS pixels whatever the cell', () => {
    expect(plateSize(2, false)).toEqual({ w: 90, h: 38 });
    expect(plateSize(2, true)).toEqual({ w: 58, h: 23 });
  });

  it('never gets too small for the word', () => {
    expect(plateSize(6, false)).toEqual({ w: 45, h: 19 });
    expect(plateSize(6, true)).toEqual({ w: 45, h: 19 });
  });
});

describe('openPlate', () => {
  it('is a gold plate with night letters', () => {
    const at = drawn(0);
    expect(at(MIDDLE, ROOM)).toBe(2);
    expect(at(O.x, O.y)).toBe(0);
    expect(at(O.x + 2, O.y)).toBe(2);
  });

  it('has a lower edge in shade until it is lit', () => {
    const bottom = ROOM + PLATE.h - 1;
    expect(drawn(0)(MIDDLE, bottom)).toBe(1);
    expect(drawn(1)(MIDDLE, bottom)).toBe(2);
  });

  it('lights a gold edge around itself, in two steps', () => {
    expect(ring(0, -1)).toBe(CANVAS.w * CANVAS.h - PLATE.w * PLATE.h);
    expect(ring(0.5, 2)).toBeGreaterThan(0);
    expect(ring(1, 2)).toBeGreaterThan(ring(0.5, 2));
    // Dots, not a solid line: the plate's own edge stays readable.
    expect(drawn(1)(MIDDLE, ROOM - 1)).not.toBe(drawn(1)(MIDDLE + 1, ROOM - 1));
  });

  it('goes down by one cell while it is pressed, its lit edge with it', () => {
    for (const lit of [0, 1]) {
      const up = drawn(lit);
      const down = drawn(lit, true);
      for (let y = 1; y < CANVAS.h; y++)
        for (let x = 0; x < CANVAS.w; x++) expect(down(x, y)).toBe(up(x, y - 1));
    }
  });
});

/** The alpha of every cell of the last drawing, row by row. */
let alpha: number[] = [];

const props = { href: '/games/lanterns', label: 'Open Lanterns over Hollow Bay', cell: 4, small: false };
const open = (more = {}) => render(OpenButton, { ...props, ...more }).getByRole('link', { name: 'Open Lanterns over Hollow Bay' });
// A 45 × 19 plate with 4 cells of room: 53 × 27 cells.
const painted = () => alpha.filter((a) => a > 0).length;
const firstRow = () => Math.floor(alpha.findIndex((a) => a > 0) / 53);

describe('OpenButton', () => {
  beforeEach(() => {
    alpha = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: (image: { data: Uint8ClampedArray }) => (alpha = Array.from(image.data.filter((_, i) => i % 4 === 3))),
    } as never);
    // Changes at once, so a drawing is the finished one.
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('is a link that is exactly the plate, under a drawing with room around it', () => {
    const link = open();
    expect(link.getAttribute('href')).toBe('/games/lanterns');
    expect([link.style.width, link.style.height]).toEqual(['180px', '76px']);
    const canvas = link.querySelector('canvas')!;
    expect([canvas.width, canvas.height, canvas.style.width]).toEqual([53, 27, '212px']);
  });

  it('draws anew for another cell and for the small size', async () => {
    const { container, rerender } = render(OpenButton, props);
    await rerender({ ...props, cell: 2, small: true });
    const canvas = container.querySelector('canvas')!;
    expect([canvas.width, canvas.height, canvas.style.width]).toEqual([66, 31, '132px']);
  });

  it('lights while the pointer is on it', async () => {
    const link = open();
    await vi.waitFor(() => expect(painted()).toBeGreaterThan(0));
    const rest = painted();
    await fireEvent.mouseEnter(link);
    await vi.waitFor(() => expect(painted()).toBeGreaterThan(rest));
    await fireEvent.mouseLeave(link);
    await vi.waitFor(() => expect(painted()).toBe(rest));
  });

  it('lights while it has the keyboard, also when the pointer comes and goes', async () => {
    const link = open();
    await vi.waitFor(() => expect(painted()).toBeGreaterThan(0));
    const rest = painted();
    link.focus();
    await vi.waitFor(() => expect(painted()).toBeGreaterThan(rest));
    const lit = painted();
    await fireEvent.mouseEnter(link);
    await fireEvent.mouseLeave(link);
    await new Promise((done) => setTimeout(done, 50));
    expect(painted()).toBe(lit);
    link.blur();
    await vi.waitFor(() => expect(painted()).toBe(rest));
  });

  it('stays the same focused link, and lit, when it is drawn anew', async () => {
    const view = render(OpenButton, props);
    const link = view.getByRole('link');
    link.focus();
    await view.rerender({ ...props, cell: 2, small: true });
    expect(view.getByRole('link')).toBe(link);
    expect(document.activeElement).toBe(link);
    // 66 × 31 cells, with the gold edge around the 58 × 23 plate.
    await vi.waitFor(() => expect(painted()).toBeGreaterThan(58 * 23));
  });

  it('goes down while the mouse button is pressed on it', async () => {
    const link = open();
    await vi.waitFor(() => expect(firstRow()).toBe(4));
    for (const release of [fireEvent.pointerUp, fireEvent.pointerLeave, fireEvent.pointerCancel]) {
      await fireEvent.pointerDown(link, { button: 0 });
      await vi.waitFor(() => expect(firstRow()).toBe(5));
      await release(link);
      await vi.waitFor(() => expect(firstRow()).toBe(4));
    }
  });

  it('stays up for another mouse button', async () => {
    const link = open();
    await vi.waitFor(() => expect(firstRow()).toBe(4));
    await fireEvent.pointerDown(link, { button: 2 });
    await new Promise((done) => setTimeout(done, 50));
    expect(firstRow()).toBe(4);
  });
});
