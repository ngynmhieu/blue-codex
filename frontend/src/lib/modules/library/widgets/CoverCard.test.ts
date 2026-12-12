import { render, screen, waitFor } from '@testing-library/svelte';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }));

import { invoke } from '@tauri-apps/api/core';
import CoverCard from './CoverCard.svelte';
import type { GameSummary } from '../api';

const game = (over: Partial<GameSummary> = {}): GameSummary => ({
  id: 'fft',
  title: 'Final Fantasy Tactics',
  characters: 25,
  terms: 84,
  scenes: 136,
  error: null,
  cover: null,
  ...over,
});

const invokeMock = vi.mocked(invoke);
const cover = { version: 1 as const, pixel: 'bold' as const, gold: 0.05, brightness: 0, contrast: 1.2, detail: 0.6 };

beforeEach(() => {
  invokeMock.mockReset();
});

describe('CoverCard', () => {
  it('shows the title and links the whole card to the Brief', () => {
    render(CoverCard, { game: game() });
    expect(screen.getByText('Final Fantasy Tactics')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/games/fft');
  });

  it('shows the Brief size and the status', () => {
    render(CoverCard, { game: game() });
    expect(screen.getByText('25 characters · 84 terms · 136 scenes')).toBeInTheDocument();
    expect(screen.getByText('Brief ready')).toBeInTheDocument();
  });

  it('shows why a game cannot be read', () => {
    render(CoverCard, { game: game({ characters: 0, terms: 0, scenes: 0, error: 'terms.json is not valid' }) });
    expect(screen.getByText('Cannot read')).toBeInTheDocument();
    expect(screen.getByText('terms.json is not valid')).toBeInTheDocument();
  });

  it('has a progress meter at zero', () => {
    render(CoverCard, { game: game() });
    expect(screen.getByLabelText('Translation progress: not started')).toBeInTheDocument();
  });

  it('says when a game has no Brief yet', () => {
    render(CoverCard, { game: game({ characters: 0, terms: 0, scenes: 0 }) });
    expect(screen.getByText('No Brief yet')).toBeInTheDocument();
  });

  it('uses singular nouns for a count of one', () => {
    render(CoverCard, { game: game({ characters: 1, terms: 1, scenes: 1 }) });
    expect(screen.getByText('1 character · 1 term · 1 scene')).toBeInTheDocument();
  });

  it('hides the counts line when the game cannot be read', () => {
    render(CoverCard, { game: game({ error: 'bad' }) });
    expect(screen.queryByText(/characters ·/)).not.toBeInTheDocument();
  });

  it('does not fetch a cover when the game has none', () => {
    render(CoverCard, { game: game() });
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it('loads the cover once when the game has one', async () => {
    invokeMock.mockResolvedValue(Array.from({ length: 76_800 }, () => 100));
    const g = game({ cover });
    const { rerender } = render(CoverCard, { game: g });
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('get_cover', { id: 'fft' }));
    await rerender({ game: g });
    expect(invokeMock.mock.calls.filter((c) => c[0] === 'get_cover').length).toBe(1);
    expect(screen.getByText('Final Fantasy Tactics')).toBeInTheDocument();
  });

  it('still shows the card when the cover cannot be read', async () => {
    invokeMock.mockRejectedValue('cover.bin is missing');
    render(CoverCard, { game: game({ cover }) });
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('get_cover', { id: 'fft' }));
    expect(screen.getByRole('link')).toHaveAttribute('href', '/games/fft');
  });
});
