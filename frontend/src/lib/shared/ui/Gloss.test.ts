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

  it('grows to 1 over about 900 ms without reduced motion', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    try {
      const { container, rerender } = render(Gloss, { active: false });
      const el = container.querySelector('[data-progress]')!;
      await rerender({ active: true });
      await vi.advanceTimersByTimeAsync(450);
      const mid = Number(el.getAttribute('data-progress'));
      expect(mid).toBeGreaterThan(0.2);
      expect(mid).toBeLessThan(0.8);
      await vi.advanceTimersByTimeAsync(600);
      expect(el).toHaveAttribute('data-progress', '1');
    } finally {
      vi.useRealTimers();
    }
  });
});
