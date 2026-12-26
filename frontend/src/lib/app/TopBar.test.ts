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
  it('has one link, the brand, and it leads to the Library', () => {
    render(TopBar);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link', { name: /Blue Codex/ })).toHaveAttribute('href', '/');
  });

  it('renders the status snippet', () => {
    const status = createRawSnippet(() => ({ render: () => '<span>PC ready</span>' }));
    render(TopBar, { status });
    expect(screen.getByText('PC ready')).toBeInTheDocument();
  });

  it('the bar is a drag region', () => {
    render(TopBar);
    expect(screen.getByRole('banner')).toHaveAttribute('data-tauri-drag-region');
  });

  it('shows the logo', () => {
    render(TopBar);
    expect(screen.getByRole('img', { name: 'Blue Codex' })).toBeInTheDocument();
  });

  it('has the window buttons', () => {
    render(TopBar);
    for (const name of ['Minimise', 'Maximise', 'Close']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });
});
