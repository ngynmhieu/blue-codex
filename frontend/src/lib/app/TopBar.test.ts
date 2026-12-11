import { render, screen } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, it, expect } from 'vitest';
import TopBar from './TopBar.svelte';

describe('TopBar', () => {
  it('marks Library current on the library section', () => {
    render(TopBar, { active: 'library' });
    expect(screen.getByRole('link', { name: 'Library' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Play' })).not.toHaveAttribute('aria-current');
  });

  it('marks Play current on the play section', () => {
    render(TopBar, { active: 'play' });
    expect(screen.getByRole('link', { name: 'Play' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Library' })).not.toHaveAttribute('aria-current');
  });

  it('has no Prepare, Settings or Model link', () => {
    render(TopBar, { active: 'library' });
    for (const name of ['Prepare', 'Settings', 'Model']) {
      expect(screen.queryByRole('link', { name })).toBeNull();
    }
  });

  it('renders the status snippet', () => {
    const status = createRawSnippet(() => ({ render: () => '<span>PC ready</span>' }));
    render(TopBar, { active: 'library', status });
    expect(screen.getByText('PC ready')).toBeInTheDocument();
  });
});
