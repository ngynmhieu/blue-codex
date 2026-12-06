import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import Nav from './Nav.svelte';

describe('Nav', () => {
  it('renders the three sections and marks the active one', () => {
    render(Nav, { active: 'library' });
    expect(screen.getByText('Library')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('Prepare')).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings/models');
  });

  it('links to the model test next to Settings and marks it when open', () => {
    render(Nav, { active: 'eval' });
    const link = screen.getByRole('link', { name: 'Model test' });
    expect(link).toHaveAttribute('href', '/eval');
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Settings' })).not.toHaveAttribute('aria-current');
  });
});
