// What Play remembers between sittings, in the window's local storage. Device
// ids only mean something to this window, so they do not belong in a file.
import type { Choice, Device } from './card';

const KEY = 'blue-codex.play';

export interface PlaySettings {
  choice: Choice | null;
  /** 0 to 1. */
  volume: number;
  muted: boolean;
  /** The game played last. */
  game: string | null;
  /** The player's name for the hero, by game. */
  heroes: Record<string, string>;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isDevice = (v: unknown): v is Device => isObject(v) && [v.id, v.label, v.group].every((x) => typeof x === 'string');
const isChoice = (v: unknown): v is Choice => isObject(v) && isDevice(v.video) && (v.audio === null || isDevice(v.audio));

/** Anything missing or damaged becomes its default. */
export function loadSettings(): PlaySettings {
  let saved: unknown;
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    saved = {};
  }
  const s = isObject(saved) ? saved : {};
  return {
    choice: isChoice(s.choice) ? s.choice : null,
    volume: typeof s.volume === 'number' && s.volume >= 0 && s.volume <= 1 ? s.volume : 1,
    muted: s.muted === true,
    game: typeof s.game === 'string' ? s.game : null,
    heroes: isObject(s.heroes) && Object.values(s.heroes).every((name) => typeof name === 'string') ? (s.heroes as Record<string, string>) : {},
  };
}

export function saveSettings(change: Partial<PlaySettings>) {
  localStorage.setItem(KEY, JSON.stringify({ ...loadSettings(), ...change }));
}
