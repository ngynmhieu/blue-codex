import { render } from '@testing-library/svelte';
import { afterEach, expect, it, vi } from 'vitest';

const goto = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ goto }));

import Page from './+page.svelte';

afterEach(() => vi.unstubAllEnvs());

it('goes home and shows nothing outside development', () => {
  vi.stubEnv('DEV', false);
  const { container } = render(Page);
  expect(goto).toHaveBeenCalledWith('/');
  expect(container.querySelector('.book')).toBeNull();
});
