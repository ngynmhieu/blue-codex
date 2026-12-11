import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import GameCard from './GameCard.svelte';
import type { GameSummary } from '../api';

const game = (over: Partial<GameSummary> = {}): GameSummary => ({
  id: 'fft',
  title: 'Final Fantasy Tactics',
  characters: 30,
  terms: 84,
  scenes: 106,
  error: null,
  ...over,
});

describe('GameCard', () => {
  it('shows the Brief size and links to it', () => {
    render(GameCard, { game: game() });
    expect(screen.getByText('Brief ready')).toBeInTheDocument();
    expect(screen.getByText(/30 characters · 84 terms/)).toBeInTheDocument();
    expect(screen.getByText(/106 scenes in the story/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Brief' })).toHaveAttribute('href', '/games/fft');
  });

  it('says when a game has no Brief yet', () => {
    render(GameCard, { game: game({ characters: 0, terms: 0, scenes: 0 }) });
    expect(screen.getByText('No Brief yet')).toBeInTheDocument();
  });

  it('shows why a game cannot be read', () => {
    render(GameCard, { game: game({ characters: 0, terms: 0, scenes: 0, error: 'terms.json is not valid' }) });
    expect(screen.getByText('Cannot read')).toBeInTheDocument();
    expect(screen.getByText('terms.json is not valid')).toBeInTheDocument();
  });
});
