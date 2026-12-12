import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../api', () => ({ pickGameFolder: vi.fn(), importGame: vi.fn() }));

import { pickGameFolder, importGame } from '../api';
import AddGameCard from './AddGameCard.svelte';

const pick = vi.mocked(pickGameFolder);
const importMock = vi.mocked(importGame);

beforeEach(() => {
  pick.mockReset();
  importMock.mockReset();
});

const card = () => screen.getByRole('button', { name: 'Add a game' });

describe('AddGameCard', () => {
  it('imports the picked folder', async () => {
    pick.mockResolvedValue('C:/x/fft');
    importMock.mockResolvedValue('fft');
    const onadded = vi.fn();
    render(AddGameCard, { onadded });
    await fireEvent.click(card());
    await waitFor(() => expect(onadded).toHaveBeenCalledWith('fft'));
    expect(importMock).toHaveBeenCalledWith('C:/x/fft');
  });

  it('does nothing when the picker is cancelled', async () => {
    pick.mockResolvedValue(null);
    const onadded = vi.fn();
    render(AddGameCard, { onadded });
    await fireEvent.click(card());
    await waitFor(() => expect(pick).toHaveBeenCalled());
    await Promise.resolve();
    expect(importMock).not.toHaveBeenCalled();
    expect(onadded).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the refusal', async () => {
    pick.mockResolvedValue('C:/x/fft');
    importMock.mockRejectedValue('A game called "fft" is already in your library.');
    const onadded = vi.fn();
    render(AddGameCard, { onadded });
    await fireEvent.click(card());
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('A game called "fft" is already in your library.');
    expect(onadded).not.toHaveBeenCalled();
  });

  it('clears an earlier refusal after a later import succeeds', async () => {
    pick.mockResolvedValue('C:/x/fft');
    importMock.mockRejectedValueOnce('That folder has no game.json').mockResolvedValueOnce('fft');
    const onadded = vi.fn();
    render(AddGameCard, { onadded });
    await fireEvent.click(card());
    await screen.findByRole('alert');
    await fireEvent.click(card());
    await waitFor(() => expect(onadded).toHaveBeenCalledWith('fft'));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('ignores clicks while an import runs', async () => {
    let finish: (id: string) => void = () => {};
    pick.mockResolvedValue('C:/x/fft');
    importMock.mockReturnValue(new Promise<string>((r) => (finish = r)));
    const onadded = vi.fn();
    render(AddGameCard, { onadded });
    await fireEvent.click(card());
    await waitFor(() => expect(card().getAttribute('aria-busy')).toBe('true'));
    await fireEvent.click(card());
    expect(pick).toHaveBeenCalledTimes(1);
    finish('fft');
    await waitFor(() => expect(onadded).toHaveBeenCalledTimes(1));
    expect(card().getAttribute('aria-busy')).toBe('false');
  });

  it('has no instructions', () => {
    render(AddGameCard, { onadded: vi.fn() });
    expect(document.body.textContent).not.toContain('game.json');
  });
});
