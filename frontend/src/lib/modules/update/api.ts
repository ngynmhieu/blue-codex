// Typed wrappers over backend/crates/blue-codex-app/src/commands/update.rs.
import { Channel, invoke } from '$lib/shared/api';

export interface NewVersion {
  version: string;
  /** Its part of CHANGELOG.md. */
  notes: string;
}

/** Null when this is the newest version; always null in a development build. */
export const checkUpdate = () => invoke<NewVersion | null>('check_update');

/** Downloads the version that the last check found, telling how far it is. */
export function downloadUpdate(onpercent: (percent: number) => void) {
  const progress = new Channel<number>();
  progress.onmessage = onpercent;
  return invoke<void>('download_update', { progress });
}

/** Installs what was downloaded: closes the app and opens the new version. It comes back only when that fails. */
export const installUpdate = () => invoke<void>('install_update');
