import { createRawSnippet, flushSync } from 'svelte';
import { render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const stage = vi.hoisted(() => ({ resize: vi.fn(), page: vi.fn(), draw: vi.fn(), bytes: vi.fn(() => 0), stop: vi.fn() }));
const createStage = vi.hoisted(() => vi.fn());
vi.mock('../book/stage', async (original) => ({ ...(await original<object>()), createStage }));
const drawStill = vi.hoisted(() => vi.fn());
vi.mock('../book/still', () => ({ drawStill }));

import Book from './Book.svelte';

const page = createRawSnippet<[number, 'L' | 'R']>((n, side) => ({ render: () => `<p>page ${n()}${side()}</p>` }));
const size = (width: number, height: number) => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(height);
};
const canvases = () => [...document.querySelectorAll('canvas')].map((c) => !c.classList.contains('off'));

beforeEach(() => {
  size(1280, 760);
  createStage.mockReset().mockReturnValue(stage);
  Object.values(stage).forEach((f) => f.mockClear());
  drawStill.mockClear();
});
afterEach(() => vi.restoreAllMocks());

describe('Book', () => {
  it('has only the open spread and its neighbours', () => {
    render(Book, { at: 3, spreads: 9, page });
    expect(screen.getAllByText(/^page/).map((p) => p.textContent)).toEqual(['page 2L', 'page 2R', 'page 3L', 'page 3R', 'page 4L', 'page 4R']);
    expect(document.querySelectorAll('.spread:not(.hidden)')).toHaveLength(1);
  });

  it('hides the sharp words while a page turns, and lets them lie above it at rest', async () => {
    const { rerender } = render(Book, { at: 1, spreads: 3, page });
    await rerender({ at: 1.5 });
    expect(document.querySelectorAll('.spread:not(.hidden)')).toHaveLength(0);
    await vi.waitFor(() => expect(stage.draw).toHaveBeenCalled());
    const view = stage.draw.mock.lastCall![0];
    expect(view.sharp(1)).toBe(false);
    await rerender({ at: 2 });
    expect(view.sharp(2)).toBe(true);
  });

  it('keeps the large lines of the opening in dots in a wide window', async () => {
    size(2560, 1396);
    render(Book, { at: 0, spreads: 3, page });
    await vi.waitFor(() => expect(stage.draw).toHaveBeenCalled());
    expect(stage.draw.mock.lastCall![0].sharp(0)).toBe(false);
    expect(document.querySelector<HTMLElement>('.spread')!.style.opacity).toBe('0');
  });

  it('stands still where the graphics card cannot draw', async () => {
    createStage.mockReturnValue(null);
    render(Book, { at: 1.4, spreads: 3, page });
    await vi.waitFor(() => expect(drawStill).toHaveBeenCalled());
    expect(canvases()).toEqual([false, true]);
    // Never a page half turned: the nearest spread, with its words.
    expect(drawStill.mock.lastCall![3]).toBe(1);
    expect(document.querySelectorAll('.spread:not(.hidden)')).toHaveLength(1);
  });

  it('stands still while the graphics card is lost, and goes on when it is back', async () => {
    render(Book, { at: 1, spreads: 3, page });
    const canvas = document.querySelector('canvas')!;
    const lost = new Event('webglcontextlost', { cancelable: true });
    canvas.dispatchEvent(lost);
    flushSync();
    expect(lost.defaultPrevented).toBe(true);
    expect(canvases()).toEqual([false, true]);
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    flushSync();
    expect(createStage).toHaveBeenCalledTimes(2);
    expect(canvases()).toEqual([true, false]);
  });

  it('gives everything back when it goes', () => {
    render(Book, { at: 0, spreads: 3, page }).unmount();
    expect(stage.stop).toHaveBeenCalled();
  });
});
