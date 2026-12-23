import { expect, it } from 'vitest';
import { strength } from './shadow';

const mix = (bright: number) => Array.from({ length: 100 }, (_, n) => (n < bright ? 230 : 10));

it('follows the brightest part behind the words', () => {
  expect(strength(mix(0))).toBe(0);
  expect(strength(mix(100))).toBe(1);
  expect(strength(mix(20))).toBeGreaterThan(0);
  expect(strength(mix(5))).toBe(0);
  expect(strength(Array(10).fill(255 * 0.37))).toBeCloseTo(0.5);
});

it('is strong when nothing could be measured', () => {
  expect(strength([])).toBe(1);
});
