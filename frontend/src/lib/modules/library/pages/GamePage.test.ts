import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Brief } from '../api';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }));

import { invoke } from '@tauri-apps/api/core';
import GamePage from './GamePage.svelte';

const invokeMock = vi.mocked(invoke);

const brief: Brief = {
  game: { id: 'fft', title: 'Final Fantasy Tactics: The Ivalice Chronicles', card: 'A war story.', register: 'Light cổ trang.', created: '2026-12-09', source_document: null, hero_name: null, brief_by: 'Claude' },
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
    { id: 'p', title: 'Prologue: Monks', story_so_far: '', scenes: [{ id: 'p-1', title: 'At prayer', summary: 'It rains.' }] },
    { id: 'c1', title: 'Chapter 1: The Meager', story_so_far: 'After the war.', scenes: [{ id: 'c1-partings', title: 'Partings', summary: 'Tietra dies.' }] },
  ],
  cover: null,
};

const openTab = async (name: RegExp) => fireEvent.click(await screen.findByRole('tab', { name }));

beforeEach(() => {
  localStorage.clear();
  invokeMock.mockReset();
  invokeMock.mockResolvedValue(brief);
});

describe('GamePage', () => {
  it('shows the title in two sizes, four tabs, and the people first', async () => {
    render(GamePage, { id: 'fft' });
    const title = await screen.findByRole('heading', { level: 1 });
    expect(title).toHaveTextContent('Final Fantasy TacticsThe Ivalice Chronicles');
    expect(title.querySelector('small')).toHaveTextContent('The Ivalice Chronicles');
    expect(invokeMock).toHaveBeenCalledWith('get_brief', { id: 'fft' });
    expect(screen.getAllByRole('tab').map((t) => t.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['People 2', 'Words 2', 'Story 2', 'Notes']);
    expect(screen.getByRole('tab', { name: 'People 2' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('option', { name: 'Delita' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { name: 'Delita' })).toBeInTheDocument();
  });

  it('has a door back to the Library, also when the game does not open', async () => {
    const { unmount } = render(GamePage, { id: 'fft' });
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByRole('link', { name: 'Leave' })).toHaveAttribute('href', '/');
    // The word is there to be shown when the door is pointed at, as in Play.
    expect(screen.getByText('Leave')).not.toHaveClass('on');
    await fireEvent.mouseEnter(screen.getByRole('link', { name: 'Leave' }));
    expect(screen.getByText('Leave')).toHaveClass('on');
    unmount();
    invokeMock.mockRejectedValue('No such game.');
    render(GamePage, { id: 'gone' });
    await screen.findByRole('alert');
    expect(screen.getByRole('link', { name: 'Leave' })).toBeInTheDocument();
  });

  it('keeps what the story changes about a person covered until asked', async () => {
    render(GamePage, { id: 'fft' });
    expect(await screen.findByRole('row', { name: 'Ramza tớ cậu' })).toBeInTheDocument();
    expect(screen.queryByText('Believed dead.')).toBeNull();
    expect(screen.queryByText(/Partings/)).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Show what the story changes' }));
    expect(screen.getByText('Believed dead.')).toBeInTheDocument();
    expect(screen.getByText('Partings, to Ramza')).toBeInTheDocument();
    expect(screen.getByText('ta → cậu')).toBeInTheDocument();
    // Another person starts covered, and so does this one when it is chosen again.
    await fireEvent.click(screen.getByRole('option', { name: 'Tietra' }));
    expect(screen.queryByText('Believed dead.')).toBeNull();
  });

  it('groups the words by kind', async () => {
    render(GamePage, { id: 'fft' });
    await openTab(/Words/);
    expect(screen.getByText('em vẫn ổn mà')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'idiom' })).toBeInTheDocument();
  });

  it('covers every chapter but the first, title included, and remembers what was opened', async () => {
    const { unmount } = render(GamePage, { id: 'fft' });
    await openTab(/Story/);
    expect(screen.getByText('It rains.')).toBeInTheDocument();
    expect(screen.queryByText(/Meager|Tietra dies/)).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: /Chapter 1.*1 scene.*Show/ }));
    expect(screen.getByText('Chapter 1: The Meager')).toBeInTheDocument();
    expect(screen.getByText('Tietra dies.')).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: /Prologue.*Cover/ }));
    unmount();
    render(GamePage, { id: 'fft' });
    await openTab(/Story/);
    expect(screen.getByText('Tietra dies.')).toBeInTheDocument();
    expect(screen.queryByText('It rains.')).toBeNull();
  });

  it('Find does not look into covered chapters', async () => {
    render(GamePage, { id: 'fft' });
    await openTab(/Story/);
    await fireEvent.input(screen.getByRole('searchbox'), { target: { value: 'dies' } });
    expect(screen.queryByText(/Tietra dies/)).toBeNull();
    expect(screen.queryByText('It rains.')).toBeNull(); // open, and does not match
    expect(screen.getAllByRole('button', { name: /1 scene.*Show/ })).toHaveLength(1);
  });

  it('keeps how to translate, the cover and the text under Notes', async () => {
    const onupdatetext = vi.fn();
    render(GamePage, { id: 'fft', onupdatetext });
    await openTab(/Notes/);
    expect(screen.getByText('Light cổ trang.')).toBeInTheDocument();
    expect(screen.queryByText('A war story.')).toBeNull(); // it may tell the story
    expect(screen.getByText('Written by Claude, 2026-12-09.')).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: "Update the game's text" }));
    expect(onupdatetext).toHaveBeenCalledOnce();
  });

  it('selecting a star fills the panel', async () => {
    render(GamePage, { id: 'fft' });
    await fireEvent.click(await screen.findByRole('option', { name: 'Tietra' }));
    expect(screen.getByRole('option', { name: 'Tietra' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { name: 'Tietra' })).toBeInTheDocument();
    expect(screen.getByText('His sister.')).toBeInTheDocument();
  });

  it('Find dims the stars that do not match in the sky', async () => {
    render(GamePage, { id: 'fft' });
    await fireEvent.input(await screen.findByRole('searchbox'), { target: { value: 'tietra' } });
    expect(screen.getByRole('option', { name: 'Delita' })).toHaveAttribute('data-dim', 'true');
    expect(screen.getByRole('option', { name: 'Tietra' })).not.toHaveAttribute('data-dim');
  });

  it('Find with no match keeps the sky', async () => {
    render(GamePage, { id: 'fft' });
    await fireEvent.click(await screen.findByRole('option', { name: 'Tietra' }));
    await fireEvent.input(screen.getByRole('searchbox'), { target: { value: 'zzz' } });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(screen.getByText('Nothing matches “zzz”.')).toBeInTheDocument();
    for (const o of screen.getAllByRole('option')) expect(o).toHaveAttribute('data-dim', 'true');
    expect(screen.getByRole('option', { name: 'Tietra' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { name: 'Tietra' })).toBeInTheDocument();
  });

  it('keeps only the newest load when replies come back out of order', async () => {
    const replies: ((b: Brief) => void)[] = [];
    invokeMock.mockImplementation((cmd: string) =>
      cmd === 'get_brief' ? new Promise((r) => replies.push(r as (b: Brief) => void)) : Promise.reject(new Error(cmd)),
    );
    const { rerender } = render(GamePage, { id: 'fft' });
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

  it('counts what Find matches in every tab', async () => {
    render(GamePage, { id: 'fft' });
    await fireEvent.input(await screen.findByRole('searchbox'), { target: { value: 'tietra' } });
    expect(screen.getByRole('tab', { name: 'People 1' })).toBeInTheDocument();
    await openTab(/Words 0/);
    expect(screen.getByText('Nothing matches “tietra”.')).toBeInTheDocument();
  });

  it('shows the error when the game cannot be read', async () => {
    invokeMock.mockRejectedValue('There is no game "x".');
    render(GamePage, { id: 'x' });
    expect(await screen.findByRole('alert')).toHaveTextContent('There is no game "x".');
  });

  it('offers Set cover when the game has none, and opens the editor', async () => {
    render(GamePage, { id: 'fft' });
    await openTab(/Notes/);
    await fireEvent.click(screen.getByRole('button', { name: 'Set cover' }));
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
    render(GamePage, { id: 'fft' });
    await openTab(/Notes/);
    expect(screen.getByRole('button', { name: 'Change cover' })).toBeInTheDocument();
    expect(invokeMock.mock.calls.filter((c) => c[0] === 'get_cover')).toEqual([['get_cover', { id: 'fft' }]]);
    await fireEvent.click(screen.getByRole('button', { name: 'Remove cover' }));
    expect(await screen.findByRole('button', { name: 'Set cover' })).toBeInTheDocument();
    expect(invokeMock).toHaveBeenCalledWith('remove_cover', { id: 'fft' });
    expect(invokeMock.mock.calls.filter((c) => c[0] === 'get_brief').length).toBe(2);
  });

  it('moves the wide cover with the arrow keys and remembers where', async () => {
    const cover = { version: 1 as const, pixel: 'fine' as const, gold: 0.05, brightness: 0, contrast: 1.2, detail: 0.6 };
    invokeMock.mockImplementation(async (cmd: string) => (cmd === 'get_brief' ? { ...brief, cover } : Array.from({ length: 76_800 }, () => 90)));
    const { unmount } = render(GamePage, { id: 'fft' });
    const picture = await screen.findByRole('slider', { name: 'Which part of the cover shows' });
    expect(picture).toHaveAttribute('aria-valuenow', '13');
    await fireEvent.keyDown(picture, { key: 'ArrowDown' });
    expect(picture).toHaveAttribute('aria-valuenow', '16');
    unmount();
    render(GamePage, { id: 'fft' });
    expect(await screen.findByRole('slider', { name: 'Which part of the cover shows' })).toHaveAttribute('aria-valuenow', '16');
  });

  it('shows why the cover could not be removed', async () => {
    const cover = { version: 1 as const, pixel: 'fine' as const, gold: 0.05, brightness: 0, contrast: 1.2, detail: 0.6 };
    invokeMock.mockImplementation(async (cmd: string) => {
      if (cmd === 'get_brief') return { ...brief, cover };
      if (cmd === 'get_cover') return Array.from({ length: 76_800 }, () => 90);
      throw 'The cover file is locked';
    });
    render(GamePage, { id: 'fft' });
    await openTab(/Notes/);
    await fireEvent.click(screen.getByRole('button', { name: 'Remove cover' }));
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
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: () => {},
      drawImage: vi.fn(),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(120) }),
    })) as never;
    try {
      render(GamePage, { id: 'fft' });
      await openTab(/Notes/);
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
