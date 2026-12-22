import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Brief } from '../api';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }));

import { invoke } from '@tauri-apps/api/core';
import BriefPage from './BriefPage.svelte';

const invokeMock = vi.mocked(invoke);

const brief: Brief = {
  game: { id: 'fft', title: 'Final Fantasy Tactics', card: 'A war story.', register: 'Light cổ trang.', created: '2026-12-09', source_document: null, hero_name: null, brief_by: 'Claude' },
  characters: [
    {
      name: 'Delita',
      aliases: ['Delita Heiral'],
      description: 'A commoner.',
      arc: [{ since: 'c1-partings', note: 'Believed dead.' }],
      addresses: [
        { to: 'Ramza', since: null, vi_self: 'tớ', vi_other: 'cậu', note: null },
        { to: 'Ramza', since: 'c1-partings', vi_self: 'ta', vi_other: 'cậu', note: 'cooler' },
      ],
    },
    { name: 'Tietra', aliases: [], description: 'His sister.', arc: [], addresses: [] },
  ],
  terms: [
    { en: 'Zodiac Braves', vi: 'Dũng sĩ Hoàng Đạo', kind: 'legend', note: null },
    { en: 'my seams have held', vi: 'em vẫn ổn mà', kind: 'idiom', note: 'She is fine.' },
  ],
  chapters: [
    { id: 'c1', title: 'Chapter 1', story_so_far: 'After the war.', scenes: [{ id: 'c1-partings', title: 'Partings', summary: 'Tietra dies.' }] },
  ],
  cover: null,
};

beforeEach(() => {
  invokeMock.mockReset();
  invokeMock.mockResolvedValue(brief);
});

describe('BriefPage', () => {
  it('shows the game card and the cast with addresses by scene', async () => {
    render(BriefPage, { id: 'fft' });
    expect(await screen.findByRole('heading', { name: 'Final Fantasy Tactics' })).toBeInTheDocument();
    expect(invokeMock).toHaveBeenCalledWith('get_brief', { id: 'fft' });
    expect(screen.getByText('Light cổ trang.')).toBeInTheDocument();
    expect(screen.getByText('From Partings')).toBeInTheDocument();
    expect(screen.getByText('the start')).toBeInTheDocument();
    expect(screen.getAllByText('Partings').length).toBeGreaterThan(0);
    expect(screen.getByRole('tab', { name: 'Cast 2' })).toHaveAttribute('aria-selected', 'true');
  });

  it('switches to the glossary, grouped by kind', async () => {
    render(BriefPage, { id: 'fft' });
    await fireEvent.click(await screen.findByRole('tab', { name: 'Glossary 2' }));
    expect(screen.getByText('em vẫn ổn mà')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /idiom/ })).toBeInTheDocument();
  });

  it('shows the Cast as a sky by default, with the first character in the panel', async () => {
    render(BriefPage, { id: 'fft' });
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sky' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('option', { name: 'Delita' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { name: 'Delita' })).toBeInTheDocument();
  });

  it('selecting a star fills the panel', async () => {
    render(BriefPage, { id: 'fft' });
    await fireEvent.click(await screen.findByRole('option', { name: 'Tietra' }));
    expect(screen.getByRole('option', { name: 'Tietra' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { name: 'Tietra' })).toBeInTheDocument();
    expect(screen.getByText('His sister.')).toBeInTheDocument();
  });

  it('the List toggle shows every character as a card', async () => {
    render(BriefPage, { id: 'fft' });
    await fireEvent.click(await screen.findByRole('button', { name: 'List' }));
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Delita' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tietra' })).toBeInTheDocument();
  });

  it('Find dims the stars that do not match in the sky', async () => {
    render(BriefPage, { id: 'fft' });
    await fireEvent.input(await screen.findByRole('searchbox'), { target: { value: 'tietra' } });
    expect(screen.getByRole('option', { name: 'Delita' })).toHaveAttribute('data-dim', 'true');
    expect(screen.getByRole('option', { name: 'Tietra' })).not.toHaveAttribute('data-dim');
  });

  it('Find with no match keeps the sky in Sky view', async () => {
    render(BriefPage, { id: 'fft' });
    await fireEvent.click(await screen.findByRole('option', { name: 'Tietra' }));
    await fireEvent.input(screen.getByRole('searchbox'), { target: { value: 'zzz' } });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(screen.getByText('Nothing matches “zzz”.')).toBeInTheDocument(); // the hint above the sky
    for (const o of screen.getAllByRole('option')) expect(o).toHaveAttribute('data-dim', 'true');
    expect(screen.getByRole('option', { name: 'Tietra' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { name: 'Tietra' })).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(screen.getByText('Nothing matches “zzz”.')).toBeInTheDocument();
  });

  it('keeps only the newest load when replies come back out of order', async () => {
    const replies: ((b: Brief) => void)[] = [];
    invokeMock.mockImplementation((cmd: string) =>
      cmd === 'get_brief' ? new Promise((r) => replies.push(r as (b: Brief) => void)) : Promise.reject(new Error(cmd)),
    );
    const { rerender } = render(BriefPage, { id: 'fft' });
    await rerender({ id: 'other' });
    await rerender({ id: 'fft' });
    expect(replies.length).toBe(3);
    const titled = (title: string): Brief => ({ ...brief, game: { ...brief.game, title } });
    replies[2](titled('Newest'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Newest' })).toBeInTheDocument();
    replies[0](titled('Stale'));
    replies[1](titled('Other'));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByRole('heading', { level: 1, name: 'Newest' })).toBeInTheDocument();
    expect(screen.queryByText('Stale')).not.toBeInTheDocument();
  });

  it('filters every part with the search field', async () => {
    render(BriefPage, { id: 'fft' });
    await fireEvent.click(await screen.findByRole('button', { name: 'List' }));
    const find = await screen.findByRole('searchbox');
    await fireEvent.input(find, { target: { value: 'tietra' } });
    expect(screen.getByRole('heading', { name: 'Tietra' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Delita' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Cast 1' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Glossary 0' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Story 1' })).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('tab', { name: 'Glossary 0' }));
    expect(screen.getByText('Nothing matches “tietra”.')).toBeInTheDocument();
  });

  it('shows the error when the game cannot be read', async () => {
    invokeMock.mockRejectedValue('There is no game "x".');
    render(BriefPage, { id: 'x' });
    expect(await screen.findByRole('alert')).toHaveTextContent('There is no game "x".');
  });

  it('offers Set cover when the game has none, and opens the editor', async () => {
    render(BriefPage, { id: 'fft' });
    await fireEvent.click(await screen.findByRole('button', { name: 'Set cover' }));
    expect(screen.getByRole('dialog', { name: 'Set the cover' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove cover' })).not.toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(invokeMock).not.toHaveBeenCalledWith('set_cover', expect.anything());
  });

  it('loads the cover once, and Remove cover removes it and reloads the Brief', async () => {
    const cover = { version: 1 as const, pixel: 'fine' as const, gold: 0.05, brightness: 0, contrast: 1.2, detail: 0.6 };
    let current: Brief = { ...brief, cover };
    invokeMock.mockImplementation(async (cmd: string) => {
      if (cmd === 'get_brief') return current;
      if (cmd === 'get_cover') return Array.from({ length: 76_800 }, () => 90);
      if (cmd === 'remove_cover') {
        current = { ...brief, cover: null };
        return undefined;
      }
      throw new Error(cmd);
    });
    render(BriefPage, { id: 'fft' });
    expect(await screen.findByRole('button', { name: 'Change cover' })).toBeInTheDocument();
    expect(invokeMock.mock.calls.filter((c) => c[0] === 'get_cover')).toEqual([['get_cover', { id: 'fft' }]]);
    await fireEvent.click(screen.getByRole('button', { name: 'Remove cover' }));
    expect(await screen.findByRole('button', { name: 'Set cover' })).toBeInTheDocument();
    expect(invokeMock).toHaveBeenCalledWith('remove_cover', { id: 'fft' });
    expect(invokeMock.mock.calls.filter((c) => c[0] === 'get_brief').length).toBe(2);
  });

  it('shows why the cover could not be removed', async () => {
    const cover = { version: 1 as const, pixel: 'fine' as const, gold: 0.05, brightness: 0, contrast: 1.2, detail: 0.6 };
    invokeMock.mockImplementation(async (cmd: string) => {
      if (cmd === 'get_brief') return { ...brief, cover };
      if (cmd === 'get_cover') return Array.from({ length: 76_800 }, () => 90);
      throw 'The cover file is locked';
    });
    render(BriefPage, { id: 'fft' });
    await fireEvent.click(await screen.findByRole('button', { name: 'Remove cover' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The cover file is locked');
  });

  it('saving from the editor reloads the Brief and focuses Change cover', async () => {
    const cover = { version: 1 as const, pixel: 'fine' as const, gold: 0.05, brightness: 0, contrast: 1.2, detail: 0.6 };
    let current: Brief = brief;
    invokeMock.mockImplementation(async (cmd: string) => {
      if (cmd === 'get_brief') return current;
      if (cmd === 'get_cover') return Array.from({ length: 76_800 }, () => 90);
      if (cmd === 'set_cover') {
        current = { ...brief, cover };
        return undefined;
      }
      throw new Error(cmd);
    });
    // jsdom cannot decode pictures: a fake bitmap and a 2D context with grey pixels.
    const getContext = HTMLCanvasElement.prototype.getContext;
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 600, height: 800, close: vi.fn() })));
    HTMLCanvasElement.prototype.getContext = (() => ({
      drawImage: vi.fn(),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(120) }),
    })) as never;
    try {
      render(BriefPage, { id: 'fft' });
      await fireEvent.click(await screen.findByRole('button', { name: 'Set cover' }));
      await fireEvent.change(screen.getByLabelText(/choose a poster/i), { target: { files: [new File(['x'], 'p.png', { type: 'image/png' })] } });
      await waitFor(() => expect(screen.getByRole('button', { name: 'Save cover' })).toBeEnabled());
      await fireEvent.click(screen.getByRole('button', { name: 'Save cover' }));
      const change = await screen.findByRole('button', { name: 'Change cover' });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(invokeMock.mock.calls.filter((c) => c[0] === 'get_brief').length).toBe(2);
      expect(invokeMock).toHaveBeenCalledWith('set_cover', expect.objectContaining({ id: 'fft', settings: expect.objectContaining({ version: 1 }) }));
      await waitFor(() => expect(change).toHaveFocus());
    } finally {
      HTMLCanvasElement.prototype.getContext = getContext;
      vi.unstubAllGlobals();
    }
  });
});
