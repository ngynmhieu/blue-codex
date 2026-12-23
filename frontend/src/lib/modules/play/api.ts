// Typed wrappers over backend/crates/blue-codex-app/src/commands/play.rs.
import { invoke } from '$lib/shared/api';

/** A box in picture pixels. */
export interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Shown {
  /** The bubble's number; it stays the same while the bubble is open. */
  bubble: number;
  speaker: string;
  text: string;
  /** Where the English stands. */
  area: Area;
  /** Another bubble with a subtitle opened after this one. */
  older: boolean;
}

export interface Mark {
  bubble: number;
  area: Area;
  reason: 'not_found' | 'unsure' | 'not_translated';
  ids: string[];
}

/** What to show right now. */
export interface View {
  subtitles: Shown[];
  marks: Mark[];
  /** Many finished lines in a row were not in the script. */
  wrong_script: boolean;
}

export interface Reading {
  view: View;
  ocr_ms: number;
  /** Times the reader had to be replaced. */
  restarts: number;
  /** A sentence to show while reading does not work. */
  problem: string | null;
}

/** A grey picture, one byte per pixel. */
export interface Grey {
  width: number;
  height: number;
  bytes: Uint8Array;
}

/** `session` is the number that opening Play returned. */
export const readPicture = (session: number, { width, height, bytes }: Grey) =>
  invoke<Reading>('read_picture', bytes, { headers: { session: String(session), width: String(width), height: String(height) } });

/** Fine when that session is not open any more. */
export const closePlay = (session: number) => invoke<void>('close_play', { session });

/** A fault of the fake game's reader. */
export type Fault = 'no_english' | 'slow' | 'hang' | 'error';

export interface FakeLine {
  id: string;
  speaker: string;
  en: string;
  /** Empty for the line that is not translated. */
  vi: string;
}

export interface FakeGame {
  session: number;
  lines: FakeLine[];
}

/** Development builds only: opens Play on invented lines. */
export const openFakeGame = (fault: Fault | null) => invoke<FakeGame>('open_fake_game', { fault });
