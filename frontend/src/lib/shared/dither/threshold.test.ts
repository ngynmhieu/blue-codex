import { describe, it, expect } from 'vitest';
import { coverAmount } from './threshold';

describe('coverAmount', () => {
  const w = 64;
  const count = (progress: number, x: number) =>
    Array.from({ length: 8 }, (_, y) => coverAmount(progress, x, y, w)).filter(Boolean).length;

  it('covers nothing at progress 0', () => {
    for (let y = 0; y < 8; y++) for (let x = 0; x < w; x++) expect(coverAmount(0, x, y, w)).toBe(false);
  });

  it('covers everything at progress 1', () => {
    for (let y = 0; y < 8; y++) for (let x = 0; x < w; x++) expect(coverAmount(1, x, y, w)).toBe(true);
  });

  it('covers the left edge more than the right at progress 0.5', () => {
    expect(count(0.5, 0)).toBeGreaterThan(count(0.5, w - 1));
  });
});
