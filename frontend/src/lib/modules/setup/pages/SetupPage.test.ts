import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ install: vi.fn(), openApp: vi.fn() }));
vi.mock('../api', () => api);
const close = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ close }) }));

import SetupPage from './SetupPage.svelte';

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  api.install.mockReset().mockResolvedValue(undefined);
  api.openApp.mockReset().mockResolvedValue(undefined);
  close.mockReset();
});
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('SetupPage', () => {
  it('installs, then opens the app', async () => {
    let done = () => {};
    api.install.mockReturnValue(new Promise<void>((r) => (done = r)));
    render(SetupPage);
    await press('Install');
    expect(screen.getByRole('status')).toHaveTextContent('Installing');
    // Nothing to press while the installer runs, so it is not cut off half way.
    expect(screen.queryByRole('button')).toBeNull();
    done();
    await fireEvent.click(await screen.findByRole('button', { name: 'Open' }));
    expect(api.openApp).toHaveBeenCalledTimes(1);
  });

  it('says why it did not work, and tries again', async () => {
    api.install.mockRejectedValueOnce('The disk is full.');
    render(SetupPage);
    await press('Install');
    expect(await screen.findByRole('alert')).toHaveTextContent('The disk is full.');
    await fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Open' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('closes', async () => {
    render(SetupPage);
    await press('Close');
    expect(close).toHaveBeenCalled();
  });
});
