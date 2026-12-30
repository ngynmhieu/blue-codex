import { coverCellPx, crest, lightMapScene, type Scene } from '$lib/shared/dither';
import { getCover, type CoverSettings } from '../api';

/** What a cover slot draws: the scene, its cell size, and whether it is the game's own cover. */
export interface CoverView {
  readonly scene: Scene;
  readonly cellPx: 3 | 4;
  /** The game's own light map and gold amount, for another way to draw it. */
  readonly map: { bytes: Uint8Array; gold: number } | null;
  /** True once the game's own cover has loaded (it then takes the lantern). */
  readonly own: boolean;
  /** True while the cover is on its way: false once it is there, has failed, or there is none. */
  readonly pending: boolean;
}

/**
 * Loads a game's cover for a card or header. Call it while a component initialises,
 * with getters for the game id and its cover settings. It fetches the light map with
 * `getCover` only when the settings are set, and again only when the id or the
 * settings object changes (not on every render). New settings for the same game keep
 * the old cover on screen until the new map arrives. Until the first load, with no
 * cover, or when `getCover` fails, it shows `fallback()` (the crest by default). DitherCanvas reads
 * `lantern` only when it mounts, so a canvas with one is keyed on `scene`.
 */
export function useCover(id: () => string, cover: () => CoverSettings | null, fallback: () => Scene = () => crest): CoverView {
  /** The loaded cover; scene and cell size change together. */
  let shown = $state.raw<{ scene: Scene; cellPx: 3 | 4; map: { bytes: Uint8Array; gold: number } } | null>(null);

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
        shown = {
          scene: lightMapScene(map, settings.gold),
          cellPx: coverCellPx(settings.pixel),
          map: { bytes: map, gold: settings.gold },
        };
        shownId = want;
        settled = { id: want, settings };
      })
      .catch(() => {
        // A missing or unreadable cover file: show the fallback.
        if (!live) return;
        shown = null;
        settled = { id: want, settings };
      });
    return () => {
      live = false;
    };
  });

  return {
    get scene() {
      return shown?.scene ?? fallback();
    },
    get cellPx() {
      return shown?.cellPx ?? 4;
    },
    get map() {
      return shown?.map ?? null;
    },
    get own() {
      return shown !== null;
    },
    get pending() {
      // Compared here, not set by the effect, so it is right as soon as the id or settings change.
      return wantCover !== null && (settled?.id !== wantId || settled.settings !== wantCover);
    },
  };
}
