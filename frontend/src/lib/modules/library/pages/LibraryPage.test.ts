import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import { tick } from 'svelte';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../api', () => ({ listGames: vi.fn(), pickGameFolder: vi.fn(), importGame: vi.fn(), getCover: vi.fn() }));
vi.mock('../widgets/night', async (original) => {
  const real = await original<typeof import('../widgets/night')>();
  return { ...real, makeNight: vi.fn(real.makeNight), nightScene: vi.fn(real.nightScene) };
});

import { coverLight } from '$lib/shared/dither';
import { getCover, importGame, listGames, pickGameFolder, type CoverSettings, type GameList, type GameSummary } from '../api';
import { makeNight, nightScene } from '../widgets/night';
import LibraryPage from './LibraryPage.svelte';

const game = (id: string, title: string, over: Partial<GameSummary> = {}): GameSummary => ({
  id,
  title,
  characters: 3,
  terms: 5,
  scenes: 8,
  error: null,
  cover: null,
  ...over,
});
const bay = game('bay', 'Lanterns over Hollow Bay: The Long Night');
const reef = game('reef', 'The Glass Reef', { characters: 1, terms: 1 });
const mill = game('mill', 'The Paper Mill');
const list = (...games: GameSummary[]): GameList => ({ dir: 'C:/games', games });

const listMock = vi.mocked(listGames);
const get = vi.mocked(getCover);
const h1 = () => screen.getByRole('heading', { level: 1 });
const link = () => screen.getByRole('link');
const cover = (title: string) => screen.getByRole('button', { name: title });
const plus = () => screen.getByRole('button', { name: 'Add a game' });
const arrow = (key: 'ArrowLeft' | 'ArrowRight', more: KeyboardEventInit = {}) => fireEvent.keyDown(window, { key, ...more });
const shown = () => vi.mocked(nightScene).mock.lastCall![1];
/** Shows a page with these games, once they are there. */
async function page(...games: GameSummary[]) {
  listMock.mockResolvedValue(list(...games));
  const view = render(LibraryPage);
  if (games.length) await screen.findByRole('link');
  else await screen.findByText('No games yet');
  return view;
}

beforeEach(() => {
  localStorage.clear();
  for (const mock of [listGames, pickGameFolder, importGame, getCover, makeNight, nightScene]) vi.mocked(mock).mockClear();
  listMock.mockReset();
  get.mockReset();
  vi.mocked(pickGameFolder).mockReset();
  vi.mocked(importGame).mockReset();
});

describe('LibraryPage', () => {
  it('shows the first game: its title, its counts and the way in', async () => {
    await page(bay, reef);
    expect(h1().textContent).toBe('Lanterns over Hollow Bay');
    expect(h1().getAttribute('title')).toBe('Lanterns over Hollow Bay');
    expect(h1().getAttribute('aria-live')).toBe('polite');
    expect(screen.getByText('The Long Night').getAttribute('title')).toBe('The Long Night');
    expect(screen.getByText('3 people, 5 words')).toBeInTheDocument();
    expect(link().getAttribute('href')).toBe('/games/bay');
    expect(link().getAttribute('aria-label')).toBe('Open Lanterns over Hollow Bay: The Long Night');
  });

  it('counts one in the singular, and says when there is no Brief yet', async () => {
    await page(reef, game('new', 'Snow Market', { characters: 0, terms: 0, scenes: 0 }));
    expect(screen.getByText('1 person, 1 word')).toBeInTheDocument();
    await arrow('ArrowRight');
    expect(screen.getByText('No Brief yet')).toBeInTheDocument();
    expect(screen.queryByText(/people/)).toBeNull();
  });

  it('says why a game cannot be read, and still opens it', async () => {
    await page(game('bad', 'The Glass Reef', { characters: 0, terms: 0, scenes: 0, error: 'terms.json is not valid' }));
    expect(screen.getByText('Cannot read')).toBeInTheDocument();
    expect(screen.getByText('terms.json is not valid').getAttribute('title')).toBe('terms.json is not valid');
    expect(screen.queryByText(/people|No Brief/)).toBeNull();
    expect(link().getAttribute('href')).toBe('/games/bad');
  });

  it('shows the game chosen last', async () => {
    const first = await page(bay, reef);
    await fireEvent.click(cover('The Glass Reef'));
    expect(h1().textContent).toBe('The Glass Reef');
    expect(localStorage.getItem('blue-codex.library.game')).toBe('reef');
    first.unmount();
    await page(bay, reef);
    expect(h1().textContent).toBe('The Glass Reef');
  });

  it('shows the first game when the saved one is gone', async () => {
    localStorage.setItem('blue-codex.library.game', 'gone');
    await page(bay, reef);
    expect(h1().textContent).toBe('Lanterns over Hollow Bay');
  });

  it('goes to the neighbour with Left and Right, and stops at the ends', async () => {
    await page(bay, reef, mill);
    await arrow('ArrowLeft');
    expect(h1().textContent).toBe('Lanterns over Hollow Bay');
    await arrow('ArrowRight');
    expect(h1().textContent).toBe('The Glass Reef');
    expect(localStorage.getItem('blue-codex.library.game')).toBe('reef');
    await arrow('ArrowRight');
    await arrow('ArrowRight');
    expect(h1().textContent).toBe('The Paper Mill');
    await arrow('ArrowLeft');
    expect(h1().textContent).toBe('The Glass Reef');
  });

  it('leaves the arrows alone with a modifier or while a dialog is open', async () => {
    await page(bay, reef);
    for (const key of ['ctrlKey', 'altKey', 'shiftKey', 'metaKey']) await arrow('ArrowRight', { [key]: true });
    const dialog = document.body.appendChild(document.createElement('dialog'));
    dialog.setAttribute('open', '');
    await arrow('ArrowRight');
    dialog.remove();
    expect(h1().textContent).toBe('Lanterns over Hollow Bay');
  });

  it('ends with the picture of the game chosen last, whichever cover answers first', async () => {
    const settings: CoverSettings = { version: 1, pixel: 'fine', gold: 0.05, brightness: 0, contrast: 1.2, detail: 0.6 };
    const maps = { reef: new Uint8Array(76_800).fill(80), mill: new Uint8Array(76_800).fill(200) };
    const give: Record<string, () => void> = {};
    get.mockImplementation((id) => new Promise((done) => (give[id] = () => done(maps[id as 'reef' | 'mill']))));
    await page(bay, game('reef', 'The Glass Reef', { cover: { ...settings } }), game('mill', 'The Paper Mill', { cover: { ...settings } }));
    await waitFor(() => expect(shown()).not.toBeNull());
    const crest = shown()!.now;
    await fireEvent.click(cover('The Glass Reef'));
    await fireEvent.click(cover('The Paper Mill'));
    // The title is there at once; the old picture stays until the new one is.
    expect(h1().textContent).toBe('The Paper Mill');
    expect(shown()!.now).toBe(crest);
    await waitFor(() => expect(give.mill).toBeDefined());
    give.mill();
    await waitFor(() => expect(shown()!.before).toBe(crest));
    give.reef();
    await tick();
    await tick();
    expect(shown()!.now).toEqual(coverLight(maps.mill, 0.05));
  });

  it('shows stars alone and the + when there are no games', async () => {
    await page();
    expect(plus()).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
    expect(shown()).toBeNull();
  });

  it('chooses the game that was added', async () => {
    listMock.mockResolvedValueOnce(list(bay)).mockResolvedValueOnce(list(bay, reef));
    vi.mocked(pickGameFolder).mockResolvedValue('C:/x/reef');
    vi.mocked(importGame).mockResolvedValue('reef');
    render(LibraryPage);
    await screen.findByRole('link');
    await fireEvent.click(plus());
    await waitFor(() => expect(h1().textContent).toBe('The Glass Reef'));
    expect(localStorage.getItem('blue-codex.library.game')).toBe('reef');
  });

  it('shows only the reason when the list cannot be loaded', async () => {
    listMock.mockRejectedValue('The games folder cannot be read.');
    render(LibraryPage);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('The games folder cannot be read.');
    expect(alert.getAttribute('title')).toBe('The games folder cannot be read.');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('keeps the page when the list cannot be loaded again', async () => {
    listMock.mockResolvedValueOnce(list(bay)).mockRejectedValue('The games folder cannot be read.');
    vi.mocked(pickGameFolder).mockResolvedValue('C:/x/reef');
    vi.mocked(importGame).mockResolvedValue('reef');
    render(LibraryPage);
    await screen.findByRole('link');
    await fireEvent.click(plus());
    expect((await screen.findByRole('alert')).textContent).toBe('The games folder cannot be read.');
    expect(h1().textContent).toBe('Lanterns over Hollow Bay');
  });
});

describe('LibraryPage in its window', () => {
  const rect = (left: number, top: number, width: number, height: number) =>
    ({ x: left, y: top, left, top, width, height, right: left + width, bottom: top + height, toJSON: () => ({}) }) as DOMRect;
  /** The page under the 44 px title bar, and what stands in it. */
  let size = { width: 0, height: 0 };

  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const px = (v: string) => parseFloat(v) || 0;
      if (this.classList.contains('page')) return rect(0, 44, size.width, size.height);
      if (this.classList.contains('words')) return rect(px(this.style.left), 44 + px(this.style.top), 500, 300);
      if (this.tagName === 'A') {
        const words = this.closest<HTMLElement>('.words')!;
        return rect(px(words.style.left), 44 + px(words.style.top) + 201, 180, 76);
      }
      if (this.classList.contains('choose')) return rect(0.065 * size.width, 44 + size.height - 200, 400, 160);
      return rect(0, 0, 0, 0);
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('takes the small sizes in a window of 1700 × 600', async () => {
    size = { width: 1700, height: 556 };
    const { container } = await page(bay);
    await waitFor(() => expect(link().style.width).toBe('116px'));
    expect(container.querySelector('.page')!.classList.contains('small')).toBe(true);
    expect(container.querySelector('.row')!.classList.contains('small')).toBe(true);
  });

  it('takes the large sizes in a window of 1920 × 1080', async () => {
    size = { width: 1920, height: 1036 };
    const { container } = await page(bay);
    await waitFor(() => expect(link().style.width).toBe('180px'));
    expect(container.querySelector('.page')!.classList.contains('small')).toBe(false);
  });

  it('puts the Open link on whole cells, and quiets the stars around the words', async () => {
    size = { width: 1920, height: 1036 };
    const { container } = await page(bay);
    // Cells of 3 px: 1036 / 340.
    const words = container.querySelector<HTMLElement>('.words')!;
    await waitFor(() => expect(words.style.left).toBe('126px'));
    // top = 334.8, the row's top 836: a quarter of what is left over goes above the block.
    const linkTop = parseFloat(words.style.top) + 201;
    expect(linkTop % 3).toBe(0);
    expect(Math.abs(parseFloat(words.style.top) - (334.8 + 0.25 * (836 - 334.8 - 300)))).toBeLessThan(3);
    await waitFor(() => {
      const boxes = vi.mocked(makeNight).mock.lastCall![1];
      expect(boxes[0]).toEqual({ x0: 42 - 9, y0: expect.any(Number), x1: Math.ceil((126 + 500) / 3) + 9, y1: expect.any(Number) });
      expect(boxes).toHaveLength(2);
    });
  });
});
