// Business-agnostic helpers for talking to the Rust core.
export { Channel, invoke } from '@tauri-apps/api/core';
export { listen, type UnlistenFn } from '@tauri-apps/api/event';

/** Turns a rejected invoke into the message shown to the user. */
export const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
