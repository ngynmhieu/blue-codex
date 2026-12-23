import { beforeEach, expect, it } from 'vitest';
import { loadSettings, saveSettings } from './settings';

const DEFAULTS = { choice: null, volume: 1, muted: false, game: null, heroes: {} };

beforeEach(() => localStorage.clear());

it('starts with defaults and keeps what is saved', () => {
  expect(loadSettings()).toEqual(DEFAULTS);
  const video = { id: 'c', label: 'Card', group: 'g' };
  saveSettings({ choice: { video, audio: null }, volume: 0.4 });
  saveSettings({ heroes: { fft: 'Hiếu' }, game: 'fft' });
  expect(loadSettings()).toEqual({ ...DEFAULTS, choice: { video, audio: null }, volume: 0.4, heroes: { fft: 'Hiếu' }, game: 'fft' });
});

it('falls back to defaults for anything damaged', () => {
  for (const text of ['{oops', 'null', '7', '{"choice":{"video":7},"volume":9,"muted":"x","game":4,"heroes":{"a":1}}', '{"choice":"x","heroes":[]}']) {
    localStorage.setItem('blue-codex.play', text);
    expect(loadSettings(), text).toEqual(DEFAULTS);
  }
});
