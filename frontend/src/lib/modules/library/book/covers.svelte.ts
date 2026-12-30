/** Loads the covers of the games near you, and forgets those far away. */
import { SvelteMap } from 'svelte/reactivity';
import type { GameSummary } from '../api';
import { crestPicture, pictureOf, type StampPicture } from './stamp';

/** Covers that are fetched at the same time. */
const AT_ONCE = 4;
/** Covers that are remembered. */
const REMEMBERED = 96;

export interface Covers {
  /** Null while it is being fetched. The crest for a game without a cover, or with one that cannot be read. */
  of(game: GameSummary): StampPicture | null;
  /** The games that are near now, the most important first. Others that still wait are not fetched. */
  want(games: GameSummary[]): void;
  stop(): void;
}

const keyOf = ({ id, cover }: GameSummary) => `${id} ${JSON.stringify(cover)}`;

export function createCovers(load: (id: string) => Promise<Uint8Array>): Covers {
  /** In the order in which they were last near; the oldest first. */
  const have = new SvelteMap<string, StampPicture>();
  const coming = new Set<string>();
  let order: string[] = [];
  let waiting: GameSummary[] = [];
  let stopped = false;

  function next() {
    while (!stopped && coming.size < AT_ONCE && waiting.length) {
      const game = waiting.shift()!;
      const key = keyOf(game);
      if (have.has(key) || coming.has(key)) continue;
      coming.add(key);
      load(game.id)
        .then((map) => pictureOf(map, game.cover!))
        .catch(crestPicture)
        .then((picture) => {
          coming.delete(key);
          if (stopped) return;
          have.set(key, picture);
          order = [...order.filter((k) => k !== key), key];
          while (order.length > REMEMBERED) have.delete(order.shift()!);
          next();
        });
    }
  }

  return {
    of: (game) => (game.cover ? (have.get(keyOf(game)) ?? null) : crestPicture()),
    want(games) {
      const near = games.filter((g) => g.cover && !g.error);
      const keys = new Set(near.map(keyOf));
      order = [...order.filter((k) => !keys.has(k)), ...order.filter((k) => keys.has(k))];
      waiting = near.filter((g) => !order.includes(keyOf(g)));
      next();
    },
    stop() {
      stopped = true;
      waiting = [];
    },
  };
}
