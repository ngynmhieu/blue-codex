import { render } from '@testing-library/svelte';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

type Nav = { complete: Promise<void> };
let callback: ((n: Nav) => Promise<void> | void) | null = null;
vi.mock('$app/navigation', () => ({
  onNavigate: (cb: (n: Nav) => Promise<void> | void) => {
    callback = cb;
  },
}));

import ThresholdOverlay from './ThresholdOverlay.svelte';

function nav() {
  let done!: () => void;
  const complete = new Promise<void>((r) => (done = r));
  return { navigation: { complete }, done };
}

beforeEach(() => {
  vi.useFakeTimers();
  callback = null;
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ThresholdOverlay', () => {
  it('ends hidden after two navigations in a row', async () => {
    const { container } = render(ThresholdOverlay);
    const root = container.querySelector('[data-state]')!;
    expect(root).toHaveAttribute('data-state', 'idle');

    const a = nav();
    const pa = callback!(a.navigation);
    await vi.advanceTimersByTimeAsync(100);
    const b = nav();
    const pb = callback!(b.navigation); // starts while the first is running
    await vi.advanceTimersByTimeAsync(300);
    await pa;
    await pb;
    a.done();
    b.done();
    await vi.advanceTimersByTimeAsync(1000);
    expect(root).toHaveAttribute('data-state', 'idle');
  });

  it('does nothing with reduced motion', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const { container } = render(ThresholdOverlay);
    const r = callback!(nav().navigation);
    expect(r).toBeUndefined();
    expect(container.querySelector('[data-state]')).toHaveAttribute('data-state', 'idle');
  });
});
