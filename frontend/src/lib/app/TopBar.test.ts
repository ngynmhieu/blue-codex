import { render, screen } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, it, expect, vi } from 'vitest';

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    minimize: vi.fn(),
    toggleMaximize: vi.fn(),
    close: vi.fn(),
    isMaximized: () => Promise.resolve(false),
    onResized: () => Promise.resolve(() => {}),
  }),
}));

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

  it('the bar is a drag region', () => {
    render(TopBar, { active: 'library' });
    expect(screen.getByRole('banner')).toHaveAttribute('data-tauri-drag-region');
  });

  it('shows the logo', () => {
    render(TopBar, { active: 'library' });
    expect(screen.getByRole('img', { name: 'Blue Codex' })).toBeInTheDocument();
  });

  it('has the window buttons', () => {
    render(TopBar, { active: 'library' });
    for (const name of ['Minimise', 'Maximise', 'Close']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });
});
