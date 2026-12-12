import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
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
});
