// What the Library remembers about looking at a game, in the window's local
// storage: only how the page looks, nothing of the game itself.
const KEY = 'blue-codex.library';

export interface GameView {
  /** Which band of the cover shows across the page: 0 its top, 1 its bottom. */
  top: number;
  /** Ids of the chapters that are not covered; null = never touched. */
  open: string[] | null;
}

function all(): Record<string, Partial<GameView>> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return typeof saved === 'object' && saved !== null ? (saved as Record<string, Partial<GameView>>) : {};
  } catch {
    return {};
  }
}

/** Anything missing or damaged becomes its default. */
export function loadView(game: string): GameView {
  const v = all()[game];
  return {
    top: typeof v?.top === 'number' && v.top >= 0 && v.top <= 1 ? v.top : 0.13,
    open: Array.isArray(v?.open) && v.open.every((id) => typeof id === 'string') ? v.open : null,
  };
}

export function saveView(game: string, change: Partial<GameView>) {
  localStorage.setItem(KEY, JSON.stringify({ ...all(), [game]: { ...loadView(game), ...change } }));
}

const GAME_KEY = 'blue-codex.library.game';

/** The game the Library showed last, or null. It may be gone by now. */
export const loadGame = (): string | null => localStorage.getItem(GAME_KEY);
export const saveGame = (id: string) => localStorage.setItem(GAME_KEY, id);
