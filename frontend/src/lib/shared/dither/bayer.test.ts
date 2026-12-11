import { describe, expect, test } from 'vitest';
import { BAYER8, tone } from './bayer';

describe('BAYER8', () => {
  test('BAYER8 holds each of 0..63 once, as (m + 0.5) / 64', () => {
    const v = BAYER8.flat().map((t) => t * 64 - 0.5).sort((a, b) => a - b);
    expect(v).toEqual([...Array(64).keys()]);
    expect(BAYER8[0][0]).toBeCloseTo(0.5 / 64);
  });
});

describe('tone', () => {
  test('tone maps brightness to dark / lapis / gold', () => {
    expect(tone(0, 0.5)).toBe(0);
    expect(tone(0.49, 0.5)).toBe(1); // 2·0.49 = 0.98 > 0.5
    expect(tone(0.2, 0.5)).toBe(0); // 2·0.2 = 0.4 < 0.5
    expect(tone(0.3, 0.5)).toBe(1);
    expect(tone(0.5, 0.5)).toBe(1);
    expect(tone(0.9, 0.5)).toBe(2);
    expect(tone(1.2, 0.99)).toBe(2);
  });
});
