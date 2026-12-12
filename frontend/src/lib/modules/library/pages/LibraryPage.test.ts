import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../api', () => ({ listGames: vi.fn(), pickGameFolder: vi.fn(), importGame: vi.fn(), getCover: vi.fn() }));
vi.mock('$lib/shared/dither', async (importOriginal) => {
  const real = await importOriginal<typeof import('$lib/shared/dither')>();
  return { ...real, rasterizePageText: vi.fn(real.rasterizePageText) };
});

import { listGames, pickGameFolder, importGame, type GameList } from '../api';
import { rasterizePageText } from '$lib/shared/dither';
import LibraryPage from './LibraryPage.svelte';

const game = { id: 'fft', title: 'Final Fantasy Tactics', characters: 1, terms: 1, scenes: 1, error: null, cover: null };
const list = (games: GameList['games']): GameList => ({ dir: 'C:/games', games });
const raster = vi.mocked(rasterizePageText);

beforeEach(() => {
  vi.mocked(listGames).mockReset();
  vi.mocked(pickGameFolder).mockReset();
  vi.mocked(importGame).mockReset();
  raster.mockClear();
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

  it('shows a first load failure in place of the shelf', async () => {
    vi.mocked(listGames).mockRejectedValue('The games folder cannot be read.');
    render(LibraryPage);
    expect((await screen.findByRole('alert')).textContent).toBe('The games folder cannot be read.');
    expect(screen.queryByRole('button', { name: 'Add a game' })).toBeNull();
  });

  it('keeps the shelf when the reload after an add fails', async () => {
    vi.mocked(listGames).mockResolvedValueOnce(list([game])).mockRejectedValueOnce('The games folder cannot be read.');
    vi.mocked(pickGameFolder).mockResolvedValue('C:/x/ff2');
    vi.mocked(importGame).mockResolvedValue('ff2');
    render(LibraryPage);
    await screen.findByText('Final Fantasy Tactics');
    await fireEvent.click(screen.getByRole('button', { name: 'Add a game' }));
    expect((await screen.findByRole('alert')).textContent).toBe('The games folder cannot be read.');
    expect(screen.getByText('Final Fantasy Tactics')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add a game' })).toBeInTheDocument();
  });
});

describe('LibraryPage hero writing', () => {
  type Callback = (entries: { contentRect: { width: number; height: number } }[]) => void;
  const observers: { callback: Callback; disconnect: ReturnType<typeof vi.fn> }[] = [];
  let fontsLoad: ReturnType<typeof vi.fn>;
  let fontsReady: () => void;

  const resize = (width: number, height: number) => observers[0].callback([{ contentRect: { width, height } }]);
  const flush = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    observers.length = 0;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        disconnect = vi.fn();
        constructor(callback: Callback) {
          observers.push({ callback, disconnect: this.disconnect });
        }
        observe() {}
      },
    );
    fontsLoad = vi.fn(() => new Promise<void>((r) => (fontsReady = r)));
    Object.defineProperty(document, 'fonts', { value: { load: fontsLoad }, configurable: true });
    vi.mocked(listGames).mockResolvedValue(list([]));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete (document as { fonts?: unknown }).fonts;
  });

  it('loads the 700 face for the Vietnamese line too', () => {
    render(LibraryPage);
    expect(fontsLoad).toHaveBeenCalledTimes(1);
    const [font, text] = fontsLoad.mock.calls[0];
    expect(font).toBe('700 28px "Cormorant Garamond"');
    expect(text).toContain('Từng');
  });

  it('writes the pages after the font loads and again after a debounced resize', async () => {
    const { unmount } = render(LibraryPage);
    // jsdom lays nothing out, so the box size comes from the observer.
    resize(800, 440);
    vi.advanceTimersByTime(200);
    expect(raster).not.toHaveBeenCalled(); // the font is not loaded yet

    fontsReady();
    await flush();
    expect(raster).toHaveBeenCalledTimes(1);
    expect(raster.mock.calls[0][1]).toEqual({ width: 800, height: 440 });

    resize(800, 440);
    vi.advanceTimersByTime(200);
    expect(raster).toHaveBeenCalledTimes(1); // same size: no rebuild

    resize(1000, 440);
    vi.advanceTimersByTime(199);
    expect(raster).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(raster).toHaveBeenCalledTimes(2);
    expect(raster.mock.calls[1][1]).toEqual({ width: 1000, height: 440 });

    // Wider than the book (BOOK_ASPECT 2.88 × 440 = 1267): the mask is sized for the book.
    resize(2000, 440);
    vi.advanceTimersByTime(200);
    expect(raster).toHaveBeenCalledTimes(3);
    expect(raster.mock.calls[2][1]).toEqual({ width: 1267, height: 440 });

    unmount();
    expect(observers[0].disconnect).toHaveBeenCalled();
    resize(1200, 440);
    vi.advanceTimersByTime(200);
    expect(raster).toHaveBeenCalledTimes(3);
  });
});
