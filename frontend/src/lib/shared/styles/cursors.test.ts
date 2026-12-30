import { expect, it } from 'vitest';
// From disk: Vitest gives a stylesheet imported as text as empty.
// @ts-expect-error type error without @types/node package
import { readFileSync, readdirSync } from 'node:fs';

/** Every `.svelte` and `.css` file under `folder`. */
function styled(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry: { name: string; isDirectory(): boolean }) => {
    const path = `${folder}/${entry.name}`;
    if (entry.isDirectory()) return styled(path);
    return /\.(svelte|css)$/.test(entry.name) ? [path] : [];
  });
}

/** The app has its own mouse (ui/pointers.ts): no style may ask for a system one. */
it('sets no cursor but a dotted one', () => {
  const found: string[] = [];
  const read = styled('src');
  let dotted = 0;
  for (const file of read) {
    for (const [, value] of (readFileSync(file, 'utf8') as string).matchAll(/(?<![-\w])cursor:\s*([^;}"]+)/g)) {
      if (value.startsWith('var(--pointer-')) dotted++;
      else if (!['none', 'progress', 'inherit'].includes(value.trim())) found.push(`${file}: ${value.trim()}`);
    }
  }
  expect(read).toContain('src/lib/shared/styles/components.css');
  expect(found).toEqual([]);
  expect(dotted).toBeGreaterThan(10);
});
