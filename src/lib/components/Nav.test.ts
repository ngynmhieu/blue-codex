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
});
