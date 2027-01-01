import { expect, it } from 'vitest';
import { CELL, drawTear, makeTear } from './tear';

const tear = makeTear(1080);
const area = { left: 300, top: 300, right: 900, bottom: 600 };
function drawn(angle = 0, where: typeof area | null = area) {
  const data = new Uint8ClampedArray(tear.w * tear.h * 4);
  drawTear(tear, data, where, angle);
  return (x: number, y: number) => data[(Math.floor(y / CELL) * tear.w + Math.floor(x / CELL)) * 4 + 3] === 255;
}
/** How far down the area is open, at each column. */
const edge = (dark: ReturnType<typeof drawn>) =>
  Array.from({ length: 300 }, (_, n) => Array.from({ length: 540 }, (_, y) => y * CELL).filter((y) => y > 450 && !dark(300 + n * CELL, y)).length);

it('is clear inside and dark well outside, at any angle', () => {
  for (const angle of [0, 1, 2.5, 4]) {
    const dark = drawn(angle);
    expect([dark(600, 450), dark(315, 315), dark(885, 585)]).toEqual([false, false, false]);
    expect([dark(280, 450), dark(920, 450), dark(600, 280), dark(600, 620), dark(3, 3)]).toEqual([true, true, true, true, true]);
  }
});

it('has a rough edge that moves with the angle', () => {
  const still = edge(drawn(0));
  expect(new Set(still).size).toBeGreaterThan(3);
  expect(edge(drawn(0))).toEqual(still);
  expect(edge(drawn(1.5))).not.toEqual(still);
});

it('is dark everywhere without an area', () => {
  const dark = drawn(0, null);
  expect([dark(600, 450), dark(3, 3)]).toEqual([true, true]);
});

it('fits other picture shapes', () => {
  expect([makeTear(1440).h, makeTear(1081).h]).toEqual([720, 541]);
});
