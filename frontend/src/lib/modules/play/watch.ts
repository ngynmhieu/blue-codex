// Decides from the frames whether the picture stopped, went black, or the PC
// slept. It has no clock of its own: every call is told the time.
import type { Grey } from './api';

export const FROZEN_MS = 2000;
export const NO_PICTURE_MS = 3000;
export const SLEPT_MS = 10_000;
/** A flat picture's darkest and brightest parts are at most this far apart. */
const FLAT = 8;
const SAMPLES = 5000;

export type Watched = 'ok' | 'frozen' | 'no_picture' | 'slept';

export function pictureWatch() {
  /** The last frame, or the moment from which one is expected. */
  let alive: number | null = null;
  let flatSince: number | null = null;
  let checked: { at: number; visible: boolean } | null = null;

  return {
    /** A new frame arrived. */
    frame(now: number) {
      alive = now;
    },
    /** What the picture looks like. */
    look(grey: Grey, now: number) {
      if (!isFlat(grey.bytes)) flatSince = null;
      else flatSince ??= now;
    },
    /** Called a few times a second, and when the window is hidden or shown. */
    check(now: number, visible: boolean): Watched {
      const before = checked;
      checked = { at: now, visible };
      if (!visible || !before?.visible) {
        // A hidden window gets no frames, so waiting starts when it shows.
        alive = visible ? now : null;
        flatSince = visible ? flatSince : null;
        return 'ok';
      }
      if (now - before.at > SLEPT_MS) {
        alive = now;
        flatSince = null;
        return 'slept';
      }
      if (now - (alive ??= now) >= FROZEN_MS) return 'frozen';
      return flatSince !== null && now - flatSince >= NO_PICTURE_MS ? 'no_picture' : 'ok';
    },
  };
}

/** Black, or one colour such as a plain blue "no signal". */
function isFlat(bytes: Uint8Array): boolean {
  // An odd step does not line up with the columns of the picture.
  const step = Math.max(1, Math.floor(bytes.length / SAMPLES) | 1);
  const sample: number[] = [];
  for (let n = 0; n < bytes.length; n += step) sample.push(bytes[n]);
  sample.sort((a, b) => a - b);
  const at = (part: number) => sample[Math.floor(part * (sample.length - 1))];
  return at(0.95) - at(0.05) <= FLAT;
}
