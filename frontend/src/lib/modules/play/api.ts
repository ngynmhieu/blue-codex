// Typed wrappers over backend/crates/blue-codex-app/src/commands/play.rs and lookup.rs.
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
  /** Empty for narration. */
  speaker: string;
  text: string;
  /** Where the English stands. */
  area: Area;
  /** Another bubble with a subtitle opened after this one. It looks the same, but goes first when there is no room. */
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
  /** Many finished lines in a row were not in the script. Only the fake game's checks use it. */
  wrong_script: boolean;
}

/** A text on the screen and what became of it. */
export interface Heard {
  bubble: number;
  /** The script's name for the speaker, when it is known; else as it was read. Null for narration. */
  speaker: string | null;
  /** The English as it was read. */
  text: string;
  vi: string | null;
  /** `off_paper`: finished, but neither dialogue nor narration, so it was left out. */
  state: 'reading' | 'found' | 'not_found' | 'unsure' | 'not_translated' | 'off_paper';
}

export interface Reading {
  view: View;
  heard: Heard[];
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

/** What Play needs, apart from the capture card. A problem is a sentence to show. */
export interface PlayCheck {
  sentences: number;
  translated: number;
  /** Translations left out: they do not match this script. */
  refused: number;
  too_long: number;
  /** Why the previous copy of the text is used, if it is. */
  damaged: string | null;
  /** Why there is no text at all. */
  text_problem: string | null;
  /** Why Windows cannot read English. */
  ocr_problem: string | null;
  /** The hero's name in the script. */
  hero_name: string | null;
}

export const checkPlay = (game: string) => invoke<PlayCheck>('check_play', { game });

/** Returns the session's number. `hero` is the name the player gave the hero. */
export const openPlay = (game: string, hero: string | null) => invoke<number>('open_play', { game, hero });

/** Takes the script and translations from a folder named like the game. */
export const updateGameText = (game: string, source: string) =>
  invoke<PlayCheck>('update_game_text', { game, source });

/** `session` is the number that opening Play returned. */
export const readPicture = (session: number, { width, height, bytes }: Grey) =>
  invoke<Reading>('read_picture', bytes, { headers: { session: String(session), width: String(width), height: String(height) } });

/** Fine when that session is not open any more. */
export const closePlay = (session: number) => invoke<void>('close_play', { session });

/** A text of a selected area and its Vietnamese. */
export interface Found {
  en: string;
  vi: string;
  /** In the pixels of the picture that was sent. */
  area: Area;
  rows: number;
  /** A name over a description. */
  heading: boolean;
}

export interface Answer {
  /** Empty when no words are there. */
  found: Found[];
  /** Why the rest is missing, as a sentence. */
  problem: string | null;
}

/** Translates the words in `area` of a cut-out of the picture. A newer call ends this one. */
export const translateArea = (game: string | null, { width, height, bytes }: Grey, area: Area) =>
  invoke<Answer>('translate_area', bytes, {
    headers: Object.fromEntries(Object.entries({ game: game ?? '', width, height, ...area }).map(([name, value]) => [name, String(value)])),
  });

/** The last area is not wanted any more. */
export const cancelLookup = () => invoke<void>('cancel_lookup');

/** The model that translates areas. */
export interface ModelState {
  name: string;
  /** Why it cannot translate now, as a sentence. */
  problem: string | null;
}

export const translationModel = () => invoke<ModelState>('translation_model');

/** A fault of the fake game's reader. */
export type Fault = 'no_english' | 'slow' | 'hang' | 'error';

export interface FakeLine {
  id: string;
  speaker: string;
  en: string;
  /** Empty for the line that is not translated. */
  vi: string;
  /** Narration: on the scene, with no bubble and no name. */
  plain: boolean;
}

export interface FakeGame {
  session: number;
  lines: FakeLine[];
}

/** Development builds only: opens Play on invented lines. */
export const openFakeGame = (fault: Fault | null) => invoke<FakeGame>('open_fake_game', { fault });
