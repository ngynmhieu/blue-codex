import { render } from '@testing-library/svelte';
import { describe, it, expect, vi, afterEach } from 'vitest';
import Gloss from './Gloss.svelte';

afterEach(() => vi.unstubAllGlobals());

describe('Gloss', () => {
  it('is fully drawn at once with reduced motion', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const { container, rerender } = render(Gloss, { active: false });
    const el = container.querySelector('[data-progress]')!;
    expect(el).toHaveAttribute('data-progress', '0');
    await rerender({ active: true });
    expect(el).toHaveAttribute('data-progress', '1');
  });
});
