// Lines for the tests only; the page gets its lines from the backend.
import type { FakeLine } from '../api';

/** As many invented lines as the backend's fake game has. */
export const lines: FakeLine[] = Array.from({ length: 17 }, (_, n) => ({
  id: `l${n}`,
  speaker: ['Cook', 'Guard', 'Maid'][n % 3],
  en: n === 3 ? 'No.' : n === 14 ? `No, ${'this line is long, '.repeat(5)}really.` : n === 1 ? 'The first part ends here. The second part is longer.' : `This is the invented line with the number ${n}.`,
  vi: n === 13 ? '' : `Dòng ${n}.`,
  plain: n > 14,
}));
