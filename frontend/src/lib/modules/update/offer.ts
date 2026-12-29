// When to ask for a new version, and what was put off, for as long as the app is open.
import { checkUpdate, type NewVersion } from './api';

const ASK_AGAIN_AFTER_MS = 6 * 60 * 60 * 1000;

let asked: { at: number; answer: Promise<NewVersion | null> } | null = null;
let postponed: string | null = null;

/** The newer version, if there is one. Without internet there is none, and nothing is said. */
export async function newerVersion(now = Date.now()): Promise<NewVersion | null> {
  if (!asked || now - asked.at > ASK_AGAIN_AFTER_MS) {
    asked = { at: now, answer: checkUpdate() };
  }
  try {
    return await asked.answer;
  } catch {
    asked = null;
    return null;
  }
}

/** "Later" holds until the app is opened again, and for this version only. */
export const postpone = (version: string | null) => void (postponed = version);
export const isPostponed = (version: string) => version === postponed;
