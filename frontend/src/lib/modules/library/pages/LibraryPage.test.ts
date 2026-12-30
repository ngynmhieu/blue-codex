import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../api', () => ({ listGames: vi.fn(), pickGameFolder: vi.fn(), importGame: vi.fn(), getCover: vi.fn() }));
vi.mock('$lib/shared/dither', async (importOriginal) => {
  const real = await importOriginal<typeof import('$lib/shared/dither')>();
  return { ...real, rasterizePageText: vi.fn(real.rasterizePageText), codexPage: vi.fn(real.codexPage) };
});

import { listGames, pickGameFolder, importGame, type GameList } from '../api';
import { NO_TEXT, codexPage, rasterizePageText } from '$lib/shared/dither';
import LibraryPage from './LibraryPage.svelte';

const game = { id: 'fft', title: 'Final Fantasy Tactics', characters: 1, terms: 1, scenes: 1, error: null, cover: null };
const list = (games: GameList['games']): GameList => ({ dir: 'C:/games', games, opening: null });
const raster = vi.mocked(rasterizePageText);
const scene = vi.mocked(codexPage);

beforeEach(() => {
  vi.mocked(listGames).mockReset();
  vi.mocked(pickGameFolder).mockReset();
  vi.mocked(importGame).mockReset();
  raster.mockClear();
  scene.mockClear();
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
  const observers: { callback: () => void; observed: Element[]; disconnect: ReturnType<typeof vi.fn> }[] = [];
  let fontsLoad: ReturnType<typeof vi.fn>;
  let fontsReady: () => void;
  /** What getBoundingClientRect reports: the hero art's box and the content column's width. */
  const layout = { width: 0, height: 0, column: 0 };

  const rect = (width: number, height: number) =>
    ({ x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height, toJSON: () => ({}) }) as DOMRect;
  /** The window resizes: the art and the column take new sizes and the observer fires. */
  const resize = (width: number, height: number, column: number) => {
    Object.assign(layout, { width, height, column });
    observers[0].callback();
  };
  const flush = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  const lastHalf = () => scene.mock.calls[scene.mock.calls.length - 1][1];
  /** The resolution queries the page listens to, and their change listeners. */
  const queries: { query: string; listeners: (() => void)[] }[] = [];
  const setDpr = (dpr: number) => Object.defineProperty(window, 'devicePixelRatio', { value: dpr, configurable: true });

  beforeEach(() => {
    vi.useFakeTimers();
    observers.length = 0;
    Object.assign(layout, { width: 1280, height: 440, column: 1184 });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains('art')) return rect(layout.width, layout.height);
      if (this.classList.contains('column')) return rect(layout.column, 0);
      return rect(0, 0);
    });
    queries.length = 0;
    setDpr(1);
    vi.stubGlobal('matchMedia', (query: string) => {
      const q = { query, listeners: [] as (() => void)[] };
      queries.push(q);
      return {
        matches: false,
        addEventListener: (_: string, l: () => void) => q.listeners.push(l),
        removeEventListener: (_: string, l: () => void) => (q.listeners = q.listeners.filter((x) => x !== l)),
      };
    });
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observed: Element[] = [];
        disconnect = vi.fn();
        constructor(callback: () => void) {
          observers.push({ callback, observed: this.observed, disconnect: this.disconnect });
        }
        observe(el: Element) {
          this.observed.push(el);
        }
      },
    );
    fontsLoad = vi.fn(() => new Promise<void>((r) => (fontsReady = r)));
    Object.defineProperty(document, 'fonts', { value: { load: fontsLoad }, configurable: true });
    vi.mocked(listGames).mockResolvedValue(list([]));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete (document as { fonts?: unknown }).fonts;
    setDpr(1);
  });

  it('loads the 700 face for the Vietnamese line too', () => {
    render(LibraryPage);
    expect(fontsLoad).toHaveBeenCalledTimes(1);
    const [font, text] = fontsLoad.mock.calls[0];
    expect(font).toBe('700 28px "Cormorant Garamond"');
    expect(text).toContain('Từng');
  });

  it('spans the book over the content column before the font loads', () => {
    const { container } = render(LibraryPage);
    // 1184 of 1280 px: half of the book is 592 / 1280 of the canvas width.
    expect(scene).toHaveBeenLastCalledWith(NO_TEXT, 592 / 1280);
    expect(raster).not.toHaveBeenCalled();
    // It watches the column as well as the art: the column stops growing at 1280 px.
    expect(observers[0].observed).toEqual([container.querySelector('.art'), container.querySelector('.column')]);

    resize(2000, 440, 1184);
    vi.advanceTimersByTime(200);
    expect(lastHalf()).toBe(592 / 2000);
    expect(raster).not.toHaveBeenCalled();
  });

  it('writes the pages for the column width after the font loads and again after a debounced resize', async () => {
    const { unmount } = render(LibraryPage);
    fontsReady();
    await flush();
    expect(raster).toHaveBeenCalledTimes(1);
    // The mask is the book's width (the column) by the hero's height.
    expect(raster.mock.calls[0][1]).toEqual({ width: 1184, height: 440 });
    // One mask pixel per dither cell: the hero's cells are 2 device px, 2 CSS px at 100 %.
    expect(raster.mock.calls[0][2]).toBe(2);
    expect(scene.mock.calls[scene.mock.calls.length - 1][0]).toBe(raster.mock.results[0].value);
    expect(lastHalf()).toBe(592 / 1280);

    resize(1280, 440, 1184);
    vi.advanceTimersByTime(200);
    expect(raster).toHaveBeenCalledTimes(1); // same sizes: no rebuild

    resize(960, 440, 864);
    vi.advanceTimersByTime(199);
    expect(raster).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(raster).toHaveBeenCalledTimes(2);
    expect(raster.mock.calls[1][1]).toEqual({ width: 864, height: 440 });
    expect(lastHalf()).toBe(432 / 960);

    // A wide window: the column stops at 1184, the sky grows, the book keeps the column.
    resize(2000, 440, 1184);
    vi.advanceTimersByTime(200);
    expect(raster).toHaveBeenCalledTimes(3);
    expect(raster.mock.calls[2][1]).toEqual({ width: 1184, height: 440 });
    expect(lastHalf()).toBe(592 / 2000);

    unmount();
    expect(observers[0].disconnect).toHaveBeenCalled();
    resize(1200, 440, 1104);
    vi.advanceTimersByTime(200);
    expect(raster).toHaveBeenCalledTimes(3);
  });

  it('redraws the writing at the new cell size when the display scaling changes', async () => {
    render(LibraryPage);
    fontsReady();
    await flush();
    expect(raster).toHaveBeenCalledTimes(1);
    const watching = queries.filter((q) => q.listeners.length > 0);
    expect(watching.map((q) => q.query)).toEqual(['(resolution: 1dppx)']);

    // Windows scaling goes to 175 %: the CSS box is unchanged, the cells shrink.
    setDpr(1.75);
    watching[0].listeners[0]();
    expect(raster).toHaveBeenCalledTimes(2);
    expect(raster.mock.calls[1][1]).toEqual({ width: 1184, height: 440 });
    expect(raster.mock.calls[1][2]).toBeCloseTo(2 / 1.75);
    // It now listens for the next change from 1.75.
    expect(queries.filter((q) => q.listeners.length > 0).map((q) => q.query)).toEqual(['(resolution: 1.75dppx)']);
  });
});
