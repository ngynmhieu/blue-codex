import { beforeEach, expect, it } from 'vitest';
import { loadGame, loadView, saveGame, saveView } from './settings';

const DEFAULTS = { top: 0.13, open: null };
beforeEach(() => localStorage.clear());

it('keeps each game apart', () => {
  saveView('fft', { top: 0.5 });
  saveView('fft', { open: ['p'] });
  expect(loadView('fft')).toEqual({ top: 0.5, open: ['p'] });
  expect(loadView('zelda')).toEqual(DEFAULTS);
});

it('falls back to defaults for anything damaged', () => {
  for (const text of ['{oops', 'null', '7', '{"fft":7}', '{"fft":{"top":4,"open":[1]}}']) {
    localStorage.setItem('blue-codex.library', text);
    expect(loadView('fft'), text).toEqual(DEFAULTS);
  }
});

it('keeps the game chosen last', () => {
  expect(loadGame()).toBeNull();
  saveGame('reef');
  expect(loadGame()).toBe('reef');
  expect(localStorage.getItem('blue-codex.library.game')).toBe('reef');
});
