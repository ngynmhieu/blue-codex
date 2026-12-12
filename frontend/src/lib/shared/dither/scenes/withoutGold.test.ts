import { describe, expect, it } from 'vitest';
import { BAYER8, tone } from '../bayer';
import { crest } from './crest';
import { withoutGold } from './withoutGold';

const light = { x: 0.5, y: 0.5, on: 0 };

describe('withoutGold', () => {
  it('never lets a scene reach the gold tone, and keeps transparency', () => {
    const quiet = withoutGold(crest);
    // Gold needs 2(L − 0.5) > t, which is easiest at the smallest threshold,
    // so checking that one threshold covers all of them.
    const tMin = Math.min(...BAYER8.flat());
    const failures: { x: number; y: number; L: number }[] = [];
    for (let y = 0; y < 1; y += 0.01)
      for (let x = 0; x < 1; x += 0.01) {
        const L = quiet(x, y, 1, light, 0.75);
        if (tone(L, tMin) === 2) failures.push({ x, y, L });
      }
    expect(failures).toEqual([]);
    expect(withoutGold(() => -1)(0.5, 0.5, 0, light, 1)).toBe(-1);
  });

  it('keeps the order of brightness, so the art still reads', () => {
    const quiet = withoutGold((x) => x);
    expect(quiet(0.2, 0, 0, light, 1)).toBeLessThan(quiet(0.8, 0, 0, light, 1));
  });
});
