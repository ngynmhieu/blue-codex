import { describe, expect, test } from 'vitest';
import { cellNoise } from './math';

describe('cellNoise', () => {
  test("is the mockup's rnd: fixed values for a cell and a layer", () => {
    expect(cellNoise(0, 1)).toBe(0.663851173594594);
    expect(cellNoise(1234, 3)).toBe(0.09285543533042073);
    expect(cellNoise(216319, 5)).toBe(0.1956851810682565);
  });
});
