// The one update that runs, for as long as the app is open. It goes on while another page
// shows: the comet only reads it.
import { errorText } from '$lib/shared/api';
import { downloadUpdate, installUpdate } from './api';

interface Running {
  version: string | null;
  /** 'ready': downloaded, waiting for the Library to install it. */
  step: 'none' | 'loading' | 'ready' | 'failed';
  /** Null while the server has not said how much there is. */
  percent: number | null;
  problem: string | null;
}

export const running = $state<Running>({ version: null, step: 'none', percent: null, problem: null });

let installing = false;

function fail(e: unknown) {
  running.step = 'failed';
  running.problem = errorText(e);
}

/** Downloads the version that was found, unless one is on its way or there already. */
export function start(version: string) {
  if (running.step === 'loading' || running.step === 'ready') return;
  Object.assign(running, { version, step: 'loading', percent: null, problem: null });
  void downloadUpdate((percent) => (running.percent = percent)).then(() => (running.step = 'ready'), fail);
}

/** Installs what was downloaded, which closes the app: it comes back only when that fails. */
export async function install() {
  if (installing) return;
  installing = true;
  try {
    await installUpdate();
  } catch (e) {
    fail(e);
  } finally {
    installing = false;
  }
}

/** Drops a failed update. */
export function forget() {
  Object.assign(running, { step: 'none', percent: null, problem: null });
}
