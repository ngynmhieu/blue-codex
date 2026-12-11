import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import Nav from './Nav.svelte';

describe('Nav', () => {
  it('renders Library and Play and marks the active one', () => {
    render(Nav, { active: 'play' });
    expect(screen.getByRole('link', { name: 'Play' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Library' })).not.toHaveAttribute('aria-current');
    expect(screen.queryByRole('link', { name: 'Prepare' })).toBeNull();
  });
});
