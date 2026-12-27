// The last texts the app read and what became of them, newest first. Rust sends only what is
// on the screen now; this keeps the lines that have gone.
import type { Heard } from './api';

export const LINES_KEPT = 30;

/** `gone`: it closed before it was finished. */
export type Line = Omit<Heard, 'state'> & { state: Heard['state'] | 'gone' };

export const OUTCOMES: Record<Exclude<Line['state'], 'found'>, string> = {
  reading: 'Reading…',
  not_found: 'Not found in the script',
  unsure: 'Fits several lines of the script',
  not_translated: 'No translation yet',
  off_paper: 'Not in a speech bubble, so left out',
  gone: 'Gone before it was finished',
};

export function keep(lines: Line[], now: Heard[]): Line[] {
  const open = new Set(now.map((h) => h.bubble));
  const old = lines
    .filter((l) => !open.has(l.bubble))
    .map((l): Line => (l.state === 'reading' ? { ...l, state: 'gone' } : l));
  return [...now, ...old].sort((a, b) => b.bubble - a.bubble).slice(0, LINES_KEPT);
}
