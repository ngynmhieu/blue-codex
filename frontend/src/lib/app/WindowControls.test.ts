import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const win = vi.hoisted(() => ({
  minimize: vi.fn(() => Promise.resolve()),
  toggleMaximize: vi.fn(() => Promise.resolve()),
  close: vi.fn(() => Promise.resolve()),
  isMaximized: vi.fn(() => Promise.resolve(false)),
  onResized: vi.fn(() => Promise.resolve(() => {})),
}));

vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => win }));

import WindowControls from './WindowControls.svelte';

beforeEach(() => {
  vi.clearAllMocks();
  win.isMaximized.mockImplementation(() => Promise.resolve(false));
});

describe('WindowControls', () => {
  it('calls the window', async () => {
    render(WindowControls);
    await fireEvent.click(screen.getByRole('button', { name: 'Minimise' }));
    expect(win.minimize).toHaveBeenCalledOnce();
    await fireEvent.click(screen.getByRole('button', { name: 'Maximise' }));
    expect(win.toggleMaximize).toHaveBeenCalledOnce();
    await fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(win.close).toHaveBeenCalledOnce();
  });

  it('offers Restore when the window is maximised', async () => {
    win.isMaximized.mockImplementation(() => Promise.resolve(true));
    render(WindowControls);
    expect(await screen.findByRole('button', { name: 'Restore' })).toBeInTheDocument();
    expect(win.onResized).toHaveBeenCalledOnce();
  });
});
