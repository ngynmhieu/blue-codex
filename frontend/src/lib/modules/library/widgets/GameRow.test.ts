import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../api', () => ({ getCover: vi.fn(), pickGameFolder: vi.fn(), importGame: vi.fn() }));

import { getCover, pickGameFolder, importGame, type GameSummary } from '../api';
import { work } from '$lib/shared/work.svelte';
import GameRow from './GameRow.svelte';

const get = vi.mocked(getCover);
const pick = vi.mocked(pickGameFolder);
const importMock = vi.mocked(importGame);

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
const bay = game('bay', 'Lanterns over Hollow Bay');
const reef = game('reef', 'The Glass Reef');

function row(over: Record<string, unknown> = {}) {
  const props = { games: [bay, reef], chosen: 'bay', small: false, problem: null, onchoose: vi.fn(), onadded: vi.fn(), ...over };
  return { ...render(GameRow, props), props };
}
const plus = () => screen.getByRole('button', { name: 'Add a game' });
const cover = (title: string) => screen.getByRole('button', { name: title });

beforeEach(() => {
  get.mockReset();
  pick.mockReset();
  importMock.mockReset();
});

describe('GameRow covers', () => {
  it('asks for a game when its cover is clicked', async () => {
    const { props } = row();
    await fireEvent.click(cover('The Glass Reef'));
    expect(props.onchoose).toHaveBeenCalledWith('reef');
  });

  it('presses only the chosen one', () => {
    row();
    expect(cover('Lanterns over Hollow Bay').getAttribute('aria-pressed')).toBe('true');
    expect(cover('The Glass Reef').getAttribute('aria-pressed')).toBe('false');
  });

  it('brings the chosen cover into view', async () => {
    const seen: (string | null)[] = [];
    HTMLElement.prototype.scrollIntoView = function () {
      seen.push(this.getAttribute('aria-label'));
    };
    const { rerender, props } = row();
    await rerender({ ...props, chosen: 'reef' });
    expect(seen.at(-1)).toBe('The Glass Reef');
    delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
  });

  it('takes the focus along when another game is chosen from a focused cover', async () => {
    const { rerender, props } = row();
    cover('Lanterns over Hollow Bay').focus();
    await rerender({ ...props, chosen: 'reef' });
    expect(document.activeElement).toBe(cover('The Glass Reef'));
    // Focus that is elsewhere stays there.
    plus().focus();
    await rerender({ ...props, chosen: 'bay' });
    expect(document.activeElement).toBe(plus());
  });

  it('turns a wheel notch into a sideways scroll that goes no further', () => {
    row();
    const box = cover('The Glass Reef').parentElement!;
    Object.defineProperty(box, 'scrollLeft', { value: 0, writable: true });
    const outside = vi.fn();
    document.body.addEventListener('wheel', outside);
    const notch = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true });
    cover('The Glass Reef').dispatchEvent(notch);
    expect(box.scrollLeft).toBe(100);
    expect(notch.defaultPrevented).toBe(true);
    expect(outside).not.toHaveBeenCalled();
    document.body.removeEventListener('wheel', outside);
  });

  it('leaves zooming to the browser', () => {
    row();
    const zoom = new WheelEvent('wheel', { deltaY: 100, ctrlKey: true, bubbles: true, cancelable: true });
    cover('The Glass Reef').dispatchEvent(zoom);
    expect(zoom.defaultPrevented).toBe(false);
  });

  describe('as drawn', () => {
    let painted: Uint8ClampedArray[] = [];
    beforeEach(() => {
      painted = [];
      const root = document.documentElement.style;
      root.setProperty('--night-100', '#0e1530');
      root.setProperty('--lapis', '#7f8fd6');
      root.setProperty('--gold', '#d9ae55');
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({
        createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
        putImageData: (img: { data: Uint8ClampedArray }) => painted.push(img.data.slice()),
      })) as never);
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(private cb: ResizeObserverCallback) {}
          observe(el: Element) {
            this.cb([{ target: el, contentRect: { width: 120, height: 160 } } as ResizeObserverEntry], this as never);
          }
          disconnect() {}
        },
      );
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    /** How many cells of the last picture are lapis and gold. */
    function colours() {
      const px = painted[painted.length - 1];
      let lapis = 0;
      let gold = 0;
      for (let i = 0; i < px.length; i += 4) {
        if (px[i] === 0x7f && px[i + 1] === 0x8f && px[i + 2] === 0xd6) lapis++;
        if (px[i] === 0xd9 && px[i + 1] === 0xae && px[i + 2] === 0x55) gold++;
      }
      return { lapis, gold };
    }

    it('draws the crest with no gold for a game without a cover', () => {
      row({ games: [bay] });
      expect(colours().lapis).toBeGreaterThan(0);
      expect(colours().gold).toBe(0);
    });

    it('draws a cover with no gold, however much gold it asks for', async () => {
      const bytes = Uint8Array.from({ length: 76_800 }, (_, i) => i % 256);
      get.mockResolvedValue(bytes);
      const settings = { version: 1 as const, pixel: 'bold' as const, gold: 0.3, brightness: 0, contrast: 1.2, detail: 0.6 };
      row({ games: [game('bay', 'Lanterns over Hollow Bay', { cover: settings })] });
      const before = painted.length;
      await waitFor(() => expect(painted.length).toBeGreaterThan(before));
      expect(colours().lapis).toBeGreaterThan(0);
      expect(colours().gold).toBe(0);
    });
  });
});

describe('GameRow add', () => {
  it('imports the picked folder', async () => {
    pick.mockResolvedValue('C:/x/reef');
    importMock.mockResolvedValue('reef');
    const { props } = row();
    await fireEvent.click(plus());
    await waitFor(() => expect(props.onadded).toHaveBeenCalledWith('reef'));
    expect(importMock).toHaveBeenCalledWith('C:/x/reef');
  });

  it('does nothing when the picker is cancelled', async () => {
    pick.mockResolvedValue(null);
    const { props } = row();
    await fireEvent.click(plus());
    await waitFor(() => expect(pick).toHaveBeenCalled());
    await Promise.resolve();
    expect(importMock).not.toHaveBeenCalled();
    expect(props.onadded).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the refusal, whole in the tooltip', async () => {
    pick.mockResolvedValue('C:/x/reef');
    importMock.mockRejectedValue('A game called "reef" is already in your library.');
    const { props } = row();
    await fireEvent.click(plus());
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('A game called "reef" is already in your library.');
    expect(alert.getAttribute('title')).toBe('A game called "reef" is already in your library.');
    // It stands below the row's box, so the stars are kept off it by itself.
    expect(alert.hasAttribute('data-quiet')).toBe(true);
    expect(props.onadded).not.toHaveBeenCalled();
  });

  it('clears an earlier refusal after a later import succeeds', async () => {
    pick.mockResolvedValue('C:/x/reef');
    importMock.mockRejectedValueOnce('That folder has no game.json').mockResolvedValueOnce('reef');
    const { props } = row();
    await fireEvent.click(plus());
    await screen.findByRole('alert');
    await fireEvent.click(plus());
    await waitFor(() => expect(props.onadded).toHaveBeenCalledWith('reef'));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('ignores clicks while an import runs', async () => {
    let finish: (id: string) => void = () => {};
    pick.mockResolvedValue('C:/x/reef');
    importMock.mockReturnValue(new Promise<string>((r) => (finish = r)));
    const { props } = row();
    await fireEvent.click(plus());
    await waitFor(() => expect(plus().getAttribute('aria-busy')).toBe('true'));
    // The update waits for this.
    expect(work.running).toBe(1);
    await fireEvent.click(plus());
    expect(pick).toHaveBeenCalledTimes(1);
    finish('reef');
    await waitFor(() => expect(props.onadded).toHaveBeenCalledTimes(1));
    expect(plus().getAttribute('aria-busy')).toBe('false');
    expect(work.running).toBe(0);
  });

  it('shows the newest reason, the failed reload or the refusal', async () => {
    pick.mockResolvedValue('C:/x/reef');
    importMock.mockRejectedValue('That folder has no game.json');
    const { rerender, props } = row({ problem: 'The games folder is gone' });
    expect(screen.getByRole('alert').textContent).toContain('The games folder is gone');
    await fireEvent.click(plus());
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('That folder has no game.json'));
    await rerender({ ...props, problem: 'The list cannot be read' });
    expect(screen.getByRole('alert').textContent).toContain('The list cannot be read');
    await rerender({ ...props, problem: null });
    expect(screen.getByRole('alert').textContent).toContain('That folder has no game.json');
  });

  it('shows only the + when there are no games', () => {
    row({ games: [], chosen: null });
    expect(screen.getAllByRole('button')).toEqual([plus()]);
    expect(document.body.textContent).not.toContain('game.json');
  });
});
