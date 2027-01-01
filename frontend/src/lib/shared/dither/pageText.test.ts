import { describe, expect, it } from 'vitest';
import { coverageToInk } from './pageText';

describe('coverageToInk', () => {
  it('turns coverage into ink smoothly: faint edges drop, half-covered cells stay solid', () => {
    expect(coverageToInk(0.1)).toBe(0);
    expect(coverageToInk(0.2)).toBe(0);
    expect(coverageToInk(0.4)).toBeCloseTo(0.5);
    expect(coverageToInk(0.6)).toBe(1);
    expect(coverageToInk(0.9)).toBe(1);
  });
});
