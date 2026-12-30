import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api', () => ({ pickGameFolder: vi.fn(), importGame: vi.fn() }));

import { importGame, pickGameFolder } from '../api';
import { createAdding } from '../book/adding.svelte';
import { inventedGames } from '../book/invented';
import { album } from '../book/layout';
import type { Shelf } from './StampPage.svelte';
import Spread from './StampPageFixture.svelte';

const pick = vi.mocked(pickGameFolder);
const importMock = vi.mocked(importGame);
const added = vi.fn();
const covers = { of: vi.fn(() => null), want: vi.fn(), stop: vi.fn() };

/** `count` invented games, 2 × 2 on a page. */
function shelf(count: number): Shelf {
  const games = inventedGames(count);
  const grid = { cols: 2, rows: 2 };
  const page = album({ middle: 600, half: 600, top: 96, height: 700 }, grid, 2, [22, 40]);
  return { games, names: games.map((g) => g.title), grid, album: page, cell: 2, covers, adding: createAdding(added), shown: null };
}
const places = () => [...document.querySelectorAll('li')].map((li) => within(li).queryByRole('link')?.getAttribute('aria-label') ?? (li.querySelector('button') ? '+' : ''));
const plus = () => screen.getByRole('button');

beforeEach(() => [pick, importMock, added].forEach((f) => f.mockReset()));

describe('a spread of stamps', () => {
  it('has the games in order, then "Add a game", then empty places', () => {
    render(Spread, { shelf: shelf(5) });
    expect(places()).toEqual(['The Long Thaw', 'The Ninth Blade', 'Blue Giant', 'Dawnbreak', 'Keep of Ash', '+', '', '']);
    expect(screen.getByText('5 games')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Blue Giant' }).getAttribute('href')).toBe('/games/invented-2');
  });

  it('goes on where the spread before ended', () => {
    render(Spread, { shelf: shelf(9), spread: 2 });
    expect(places()).toEqual(['Far Orbit', '+', '', '', '', '', '', '']);
  });

  it('says one game, and has only "Add a game" without any', () => {
    const { rerender } = render(Spread, { shelf: shelf(1) });
    expect(screen.getByText('1 game')).toBeTruthy();
    void rerender({ shelf: shelf(0) });
    flushSync();
    expect(places().filter(Boolean)).toEqual(['+']);
  });

  it('says what is wrong with a game that cannot be read, or has no Brief', () => {
    render(Spread, { shelf: shelf(16), spread: 2 });
    expect(places().slice(2, 6)).toEqual(['Gatehouse, no Brief yet', "The Clockmaker's Winter: The First Snow", 'Two Rivers', 'Vow of Iron, cannot be read']);
    expect(screen.getAllByText('Cannot read')).toHaveLength(1);
  });
});

describe('adding a game', () => {
  it('hands on the new game, and nothing when the picker is closed', async () => {
    render(Spread, { shelf: shelf(3) });
    pick.mockResolvedValueOnce(null);
    await fireEvent.click(plus());
    await vi.waitFor(() => expect(plus().textContent).toContain('Add a game'));
    expect(importMock).not.toHaveBeenCalled();
    pick.mockResolvedValueOnce('D:/games/arden');
    importMock.mockResolvedValueOnce('arden');
    await fireEvent.click(plus());
    await vi.waitFor(() => expect(added).toHaveBeenCalledWith('arden'));
  });

  it('ignores clicks while one is being added', async () => {
    render(Spread, { shelf: shelf(3) });
    let finish = (_id: string) => {};
    pick.mockResolvedValue('D:/games/arden');
    importMock.mockReturnValue(new Promise((done) => (finish = done)));
    await fireEvent.click(plus());
    await vi.waitFor(() => expect(importMock).toHaveBeenCalled());
    expect(plus().textContent).toContain('Adding…');
    await fireEvent.click(plus());
    expect(pick).toHaveBeenCalledTimes(1);
    finish('arden');
    await vi.waitFor(() => expect(plus().getAttribute('aria-disabled')).toBe('false'));
  });

  it('tells a refusal on the right page, until the next one is added', async () => {
    render(Spread, { shelf: shelf(3) });
    pick.mockResolvedValue('D:/games/arden');
    importMock.mockRejectedValueOnce('That folder has no game.json.').mockResolvedValueOnce('arden');
    await fireEvent.click(plus());
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('That folder has no game.json.');
    expect(document.querySelectorAll('.bc-paper')[1].contains(alert)).toBe(true);
    await fireEvent.click(plus());
    await vi.waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
});
