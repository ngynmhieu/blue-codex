import { describe, expect, it } from 'vitest';
import type { Heard } from './api';
import { LINES_KEPT, keep } from './heard';

const heard = (bubble: number, state: Heard['state'] = 'reading', text = 'No.'): Heard => ({ bubble, speaker: null, text, vi: null, state });
const short = (lines: ReturnType<typeof keep>) => lines.map((l) => `${l.bubble} ${l.state}`);

describe('keep', () => {
  it('has the newest first, each bubble once', () => {
    let lines = keep([], [heard(1), heard(2)]);
    lines = keep(lines, [heard(1, 'not_found', 'No, wait.'), heard(2, 'found')]);
    expect(short(lines)).toEqual(['2 found', '1 not_found']);
    expect(lines[1].text).toBe('No, wait.');
  });

  it('keeps what became of a line that has gone', () => {
    const lines = keep(keep([], [heard(1, 'found'), heard(2)]), []);
    expect(short(lines)).toEqual(['2 gone', '1 found']);
  });

  it('forgets the oldest', () => {
    let lines = keep([], []);
    for (let n = 1; n <= LINES_KEPT + 5; n++) lines = keep(lines, [heard(n, 'found')]);
    expect(lines.length).toBe(LINES_KEPT);
    expect([lines[0].bubble, lines.at(-1)!.bubble]).toEqual([LINES_KEPT + 5, 6]);
  });
});
