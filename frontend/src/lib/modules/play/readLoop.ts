// Reads the picture again and again, one read at a time. The next picture is
// copied only after the last answer, so an old picture is never read (ADR-0028).
import { errorText } from '$lib/shared/api';
import type { Grey, Reading } from './api';

export const READ_EVERY_MS = 250;

export interface Timing {
  /** Copying the picture and turning it grey. */
  copy_ms: number;
  /** From sending the picture to having the answer. */
  reply_ms: number;
}

/** Starts at once; returns the function that stops it. */
export function startReading(o: {
  grab: () => Grey | null;
  read: (picture: Grey) => Promise<Reading>;
  onReading: (reading: Reading, timing: Timing) => void;
  onError: (message: string) => void;
}): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function once() {
    const began = performance.now();
    try {
      const picture = o.grab();
      if (picture) {
        const sent = performance.now();
        const reading = await o.read(picture);
        if (stopped) return;
        o.onReading(reading, { copy_ms: sent - began, reply_ms: performance.now() - sent });
      }
    } catch (e) {
      if (stopped) return;
      o.onError(errorText(e));
    }
    if (stopped) return;
    timer = setTimeout(once, Math.max(0, READ_EVERY_MS - (performance.now() - began)));
  }

  void once();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
