import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../api', () => ({ listGames: vi.fn(), pickGameFolder: vi.fn(), importGame: vi.fn(), getCover: vi.fn() }));

import { listGames, pickGameFolder, importGame, type GameList } from '../api';
import LibraryPage from './LibraryPage.svelte';

const game = { id: 'fft', title: 'Final Fantasy Tactics', characters: 1, terms: 1, scenes: 1, error: null, cover: null };
const list = (games: GameList['games']): GameList => ({ dir: 'C:/games', games });

beforeEach(() => {
  vi.mocked(listGames).mockReset();
  vi.mocked(pickGameFolder).mockReset();
  vi.mocked(importGame).mockReset();
});

describe('LibraryPage', () => {
  it('shows the title, the count and the Add a game card after the covers', async () => {
    vi.mocked(listGames).mockResolvedValue(list([game]));
    render(LibraryPage);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('The codex that knows the story');
    await screen.findByText('1 game · 1 with a Brief');
    const links = screen.getAllByRole('link');
    const add = screen.getByRole('button', { name: 'Add a game' });
    expect(links[links.length - 1].compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('reloads the shelf after a game is added', async () => {
    vi.mocked(listGames).mockResolvedValueOnce(list([])).mockResolvedValueOnce(list([game]));
    vi.mocked(pickGameFolder).mockResolvedValue('C:/x/fft');
    vi.mocked(importGame).mockResolvedValue('fft');
    render(LibraryPage);
    await screen.findByText('No games yet');
    await fireEvent.click(screen.getByRole('button', { name: 'Add a game' }));
    await screen.findByText('Final Fantasy Tactics');
    await waitFor(() => expect(listGames).toHaveBeenCalledTimes(2));
  });
});
