import { render, screen } from '@testing-library/svelte';
import { expect, it } from 'vitest';
import { INVENTED_LINE as line } from '../book/invented';
import OpeningPage, { sizeFor } from './OpeningPage.svelte';

it('has the English on the left, the Vietnamese in gold and the title on the right', () => {
  const { unmount } = render(OpeningPage, { side: 'L', line });
  expect(document.body.textContent?.trim()).toBe(`“${line.en}”`);
  unmount();
  render(OpeningPage, { side: 'R', line });
  expect(screen.getByText(`“${line.vi}”`).className).toContain('gold');
  expect(screen.getByText(line.title).className).not.toContain('gold');
});

it('has no gold while something else is the gold thing', () => {
  render(OpeningPage, { side: 'R', line, gold: false });
  expect(document.querySelector('.gold')).toBeNull();
});

it('is blank paper without a line', () => {
  render(OpeningPage, { side: 'L', line: null });
  expect(document.body.textContent?.trim()).toBe('');
});

it('makes long lines smaller, so that they stay on the page', () => {
  expect(sizeFor(30)).toBe(sizeFor(110));
  expect(sizeFor(440)).toBeCloseTo(sizeFor(110) / 2);
});
