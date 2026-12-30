import { expect, it } from 'vitest';
import { cut, shortNames } from './names';

const letters = (text: string) => text.length;

it('leaves a name that fits, and cuts a long one with …', () => {
  expect(cut('Dawnbreak', 9, letters)).toBe('Dawnbreak');
  expect(cut('Harbour of the Sea Beyond', 12, letters)).toBe('Harbour of…');
  expect(cut('Harbour of the Sea Beyond', 13, letters)).toBe('Harbour of t…');
});

it('shows what follows the colon where two names would be cut to the same', () => {
  const [first, last, alone] = ["The Clockmaker's Winter: The First Snow", "The Clockmaker's Winter: The Last Bell", 'A Winter that is long: Two'];
  expect(shortNames([first, last, alone], 16, letters)).toEqual(['The First Snow', 'The Last Bell', 'A Winter that i…']);
  expect(shortNames([first], 16, letters)).toEqual(["The Clockmaker'…"]);
});
