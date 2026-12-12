import { describe, expect, it } from 'vitest';
import { NO_TEXT, PAGE_LINES, rasterizePageText } from './pageText';

describe('rasterizePageText', () => {
  it('without a canvas returns empty text', () => {
    const text = rasterizePageText(PAGE_LINES, { width: 1280, height: 440 });
    expect(text).toBe(NO_TEXT);
    for (const [u, r] of [
      [-0.5, 0.12],
      [0.3, 0.21],
      [0.9, 0.4],
      [0, 0],
    ])
      expect([text.ink(u, r), text.gold(u, r)]).toEqual([0, 0]);
  });

  it('has four lines a side, the second on the right in gold', () => {
    expect(PAGE_LINES.filter((l) => l.side === 'left')).toHaveLength(4);
    expect(PAGE_LINES.filter((l) => l.gold)).toEqual([
      { text: 'Từng câu thoại, dịch sẵn,', side: 'right', row: 1, gold: true },
    ]);
  });
});
