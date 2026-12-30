/** Adding a game from the book. It lives beside the pages, so that turning one does not lose it. */
import { errorText } from '$lib/shared/api';
import { importGame, pickGameFolder } from '../api';

export interface Adding {
  readonly busy: boolean;
  /** Why the last try was refused. */
  readonly refused: string | null;
  start(): Promise<void>;
}

/** `added` gets the id of the new game. */
export function createAdding(added: (id: string) => void): Adding {
  let busy = $state(false);
  let refused = $state<string | null>(null);
  return {
    get busy() {
      return busy;
    },
    get refused() {
      return refused;
    },
    async start() {
      if (busy) return;
      busy = true;
      try {
        const path = await pickGameFolder();
        if (path === null) return;
        refused = null;
        added(await importGame(path));
      } catch (e) {
        refused = errorText(e);
      } finally {
        busy = false;
      }
    },
  };
}
