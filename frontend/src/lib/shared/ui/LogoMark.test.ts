import { render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import LogoMark from './LogoMark.svelte';

describe('LogoMark', () => {
  it('renders a labelled canvas', () => {
    const { getByRole } = render(LogoMark, { size: 22 });
    const img = getByRole('img', { name: 'Blue Codex' });
    expect(img.tagName).toBe('CANVAS');
    expect((img.parentElement as HTMLElement).style.width).toBe('22px');
  });
});
