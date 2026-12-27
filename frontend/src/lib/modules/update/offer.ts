// When to ask for a new version and when to offer it, for as long as the app is open.
import { checkUpdate, type NewVersion } from './api';

const ASK_AGAIN_AFTER_MS = 6 * 60 * 60 * 1000;

let asked: { at: number; answer: Promise<NewVersion | null> } | null = null;
let postponed: string | null = null;

/** The version to offer now. Without internet there is none, and nothing is said. */
export async function versionToOffer(now = Date.now()): Promise<NewVersion | null> {
  if (!asked || now - asked.at > ASK_AGAIN_AFTER_MS) {
    asked = { at: now, answer: checkUpdate() };
  }
  try {
    const found = await asked.answer;
    return found && found.version !== postponed ? found : null;
  } catch {
    asked = null;
    return null;
  }
}

/** Not offered again until the app is opened again. */
export const postpone = (version: string) => void (postponed = version);
