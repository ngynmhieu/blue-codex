import { getCover, type CoverSettings } from '../api';

/** A game's own cover, once it is there. */
export interface CoverView {
  /** Its light map and gold amount; null until it loads, without a cover, or when it cannot be read. */
  readonly map: { bytes: Uint8Array; gold: number } | null;
  /** True while the cover is on its way: false once it is there, has failed, or there is none. */
  readonly pending: boolean;
}

/**
 * Loads a game's cover for the Library's picture, a small cover or a game's page. Call it
 * while a component initialises, with getters for the game id and its cover settings. It
 * fetches the light map with `getCover` only when the settings are set, and again only when
 * the id or the settings object changes (not on every render). New settings for the same
 * game keep the old cover until the new map arrives.
 */
export function useCover(id: () => string, cover: () => CoverSettings | null): CoverView {
  let shown = $state.raw<{ bytes: Uint8Array; gold: number } | null>(null);
  // Deriveds compare by identity, so a re-render with the same id and settings object
  // does not run the effect (and fetch) again.
  const wantId = $derived(id());
  const wantCover = $derived(cover());
  /** What the last finished fetch was for, loaded or failed; null while one is under way. */
  let settled = $state.raw<{ id: string; settings: CoverSettings } | null>(null);
  /** The id the shown cover belongs to (not reactive: only the effect reads it). */
  let shownId: string | null = null;

  $effect(() => {
    const want = wantId;
    const settings = wantCover;
    // A new game, or no cover any more: drop the old picture now. New settings for the
    // same game (a reloaded Brief) keep it until the new map arrives, so nothing flashes.
    if (want !== shownId || !settings) shown = null;
    settled = null;
    if (!settings) return;
    let live = true;
    getCover(want)
      .then((map) => {
        if (!live) return;
        shown = { bytes: map, gold: settings.gold };
        shownId = want;
        settled = { id: want, settings };
      })
      .catch(() => {
        // A missing or unreadable cover file: the game has no picture.
        if (!live) return;
        shown = null;
        settled = { id: want, settings };
      });
    return () => {
      live = false;
    };
  });

  return {
    get map() {
      return shown;
    },
    get pending() {
      // Compared here, not set by the effect, so it is right as soon as the id or settings change.
      return wantCover !== null && (settled?.id !== wantId || settled.settings !== wantCover);
    },
  };
}
