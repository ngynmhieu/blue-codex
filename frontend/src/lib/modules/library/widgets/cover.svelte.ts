import { coverCellPx, crest, lightMapScene, type Scene } from '$lib/shared/dither';
import { getCover, type CoverSettings } from '../api';

/** What a cover slot draws: the scene, its cell size, and whether it is the game's own cover. */
export interface CoverView {
  readonly scene: Scene;
  readonly cellPx: 3 | 4;
  /** True once the game's own cover has loaded (it then takes the lantern). */
  readonly own: boolean;
}

/**
 * Loads a game's cover for a card or header. Call it while a component initialises,
 * with getters for the game id and its cover settings. It fetches the light map with
 * `getCover` only when the settings are set, and again only when the id or the
 * settings object changes (not on every render). Until it loads, with no cover, or
 * when `getCover` fails, it shows `fallback()` (the crest by default). DitherCanvas reads
 * `cellPx` and `lantern` when it mounts, so key the canvas on `scene`.
 */
export function useCover(id: () => string, cover: () => CoverSettings | null, fallback: () => Scene = () => crest): CoverView {
  let scene = $state.raw<Scene | null>(null);
  let cellPx = $state<3 | 4>(4);

  // Deriveds compare by identity, so a re-render with the same id and settings object
  // does not run the effect (and fetch) again.
  const wantId = $derived(id());
  const wantCover = $derived(cover());

  $effect(() => {
    const want = wantId;
    const settings = wantCover;
    scene = null;
    if (!settings) return;
    let live = true;
    getCover(want).then(
      (map) => {
        if (!live) return;
        scene = lightMapScene(map, settings.gold);
        cellPx = coverCellPx(settings.pixel);
      },
      () => {
        // A missing or unreadable cover file: keep the crest.
      },
    );
    return () => {
      live = false;
    };
  });

  return {
    get scene() {
      return scene ?? fallback();
    },
    get cellPx() {
      return scene ? cellPx : 4;
    },
    get own() {
      return scene !== null;
    },
  };
}
