import { describe, expect, it } from 'vitest';
import { diamond, lamp, roman } from './numeral';

const dark = { x: 0, y: 0, on: 0 };
const at = (level: number, y: number, inside = true) => lamp(() => inside, level)(0.5, y, 0, dark, 1);

it('writes Roman numerals from 1 to 99', () => {
  expect([1, 4, 9, 14, 40, 99].map(roman)).toEqual(['I', 'IV', 'IX', 'XIV', 'XL', 'XCIX']);
  expect([0, -1, 100, NaN].map(roman)).toEqual(['', '', '', '']);
});

it('the diamond has a middle and no corners', () => {
  expect(diamond(0.36, 0.46)).toBe(true);
  expect(diamond(0.05, 0.05)).toBe(false);
});

describe('lamp', () => {
  it('is dim lapis while dark', () => {
    for (const y of [0.1, 0.5, 0.9]) {
      expect(at(0, y)).toBeGreaterThan(0.1);
      expect(at(0, y)).toBeLessThan(0.5);
    }
  });
  it('lights from the foot up, and is gold all over when full', () => {
    expect(at(0.5, 0.9)).toBeGreaterThan(0.8);
    expect(at(0.5, 0.1)).toBeLessThan(0.5);
    for (const y of [0.2, 0.5, 0.9]) expect(at(1, y)).toBeGreaterThan(0.75);
  });
  it('never lights the night around the letters', () => {
    expect(at(1, 0.9, false)).toBe(0);
  });
});
