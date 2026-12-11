import { render, screen, fireEvent } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { Character } from '../api';
import CastSky from './CastSky.svelte';
import { layoutSky, nearestInDirection } from './sky';

const char = (name: string, aliases: string[] = [], to: string[] = []): Character => ({
  name,
  aliases,
  description: '',
  arc: [],
  addresses: to.map((t) => ({ to: t, since: null, vi_self: 'tôi', vi_other: 'cậu', note: null })),
});

const cast = [
  char('Ramza', ['Ramza Beoulve'], ['Delita']),
  char('Delita', [], ['Ramza Beoulve']),
  char('Alma', [], ['Ramza']),
  char('Ovelia', [], ['Delita']),
  char('Agrias', [], ['Ovelia']),
];

describe('CastSky', () => {
  it('is one focusable listbox with the names as HTML options', () => {
    render(CastSky, { characters: cast, selected: 1, matches: null, onselect: () => {} });
    const box = screen.getByRole('listbox');
    expect(box).toHaveAttribute('tabindex', '0');
    expect(screen.getAllByRole('option')).toHaveLength(5);
    const delita = screen.getByRole('option', { name: 'Delita' });
    expect(delita).toHaveAttribute('aria-selected', 'true');
    expect(box).toHaveAttribute('aria-activedescendant', delita.id);
  });

  it('ArrowRight selects the star to the right of the selected one', async () => {
    const pts = layoutSky(cast);
    const from = pts.findIndex((_, i) => nearestInDirection(pts, i, 'right') !== null);
    const want = nearestInDirection(pts, from, 'right');
    expect(want).not.toBeNull();
    const onselect = vi.fn();
    render(CastSky, { characters: cast, selected: from, matches: null, onselect });
    await fireEvent.keyDown(screen.getByRole('listbox'), { key: 'ArrowRight' });
    expect(onselect).toHaveBeenCalledWith(want);
  });

  it('does nothing when no star lies that way', async () => {
    const pts = layoutSky(cast);
    const from = pts.findIndex((_, i) => nearestInDirection(pts, i, 'left') === null);
    const onselect = vi.fn();
    render(CastSky, { characters: cast, selected: from, matches: null, onselect });
    await fireEvent.keyDown(screen.getByRole('listbox'), { key: 'ArrowLeft' });
    expect(onselect).not.toHaveBeenCalled();
  });

  it('Enter selects the active star, and a click selects a star', async () => {
    const onselect = vi.fn();
    render(CastSky, { characters: cast, selected: null, matches: null, onselect });
    await fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Enter' });
    expect(onselect).toHaveBeenLastCalledWith(0);
    await fireEvent.click(screen.getByRole('option', { name: 'Agrias' }));
    expect(onselect).toHaveBeenLastCalledWith(4);
  });

  it('dims the names that Find does not match', () => {
    render(CastSky, { characters: cast, selected: 0, matches: new Set([0, 2]), onselect: () => {} });
    expect(screen.getByRole('option', { name: 'Alma' })).not.toHaveAttribute('data-dim');
    expect(screen.getByRole('option', { name: 'Ovelia' })).toHaveAttribute('data-dim', 'true');
  });
});
