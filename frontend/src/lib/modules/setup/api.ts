// Typed wrappers over backend/crates/blue-codex-app/src/setup/main.rs: the setup program
// has these two commands, the app itself does not.
import { invoke } from '$lib/shared/api';

/** Comes back when Blue Codex is installed. */
export const install = () => invoke<void>('install');

/** Starts the installed app and closes the setup. */
export const openApp = () => invoke<void>('open_app');
