// Typed wrappers over backend/crates/blue-codex-app/src/commands/library.rs.
import { open } from '@tauri-apps/plugin-dialog';
import { invoke } from '$lib/shared/api';

/** How a game's cover light map was made (see backend library/cover.rs). */
export interface CoverSettings {
  version: 1;
  pixel: 'fine' | 'bold';
  gold: number;
  brightness: number;
  contrast: number;
  detail: number;
}

export interface GameSummary {
  id: string;
  title: string;
  characters: number;
  terms: number;
  scenes: number;
  /** Set when the game's files could not be read; the counts are then 0. */
  error: string | null;
  /** Null when the game has no valid cover. */
  cover: CoverSettings | null;
}

/** One line of a game for the opening pages of the book, in both languages. */
export interface OpeningLine {
  /** The game that it is from. */
  title: string;
  en: string;
  vi: string;
}

export interface GameList {
  /** The games folder, shown when there are no games yet. */
  dir: string;
  games: GameSummary[];
  /** Null when no game names a line (`opening_line` in its game.json). */
  opening: OpeningLine | null;
}

export interface GameInfo {
  id: string;
  title: string;
  card: string;
  register: string | null;
  created: string | null;
  source_document: string | null;
  /** The hero's name in the script, for games that let the player change it. */
  hero_name: string | null;
  brief_by: string | null;
}

export interface ArcNote {
  /** Scene id from which the note applies. */
  since: string;
  note: string;
}

export interface Address {
  to: string;
  /** Scene id from which this replaces the earlier entry; null = from the start. */
  since: string | null;
  vi_self: string;
  vi_other: string;
  note: string | null;
}

export interface Character {
  name: string;
  aliases: string[];
  description: string;
  arc: ArcNote[];
  addresses: Address[];
}

export interface Term {
  en: string;
  vi: string;
  kind: string | null;
  note: string | null;
}

export interface Scene {
  id: string;
  title: string;
  summary: string;
}

export interface Chapter {
  id: string;
  title: string;
  story_so_far: string;
  scenes: Scene[];
}

export interface Brief {
  game: GameInfo;
  characters: Character[];
  terms: Term[];
  chapters: Chapter[];
  cover: CoverSettings | null;
}

export const listGames = () => invoke<GameList>('list_games');
export const getBrief = (id: string) => invoke<Brief>('get_brief', { id });

/** The cover's light map: 240×320 bytes, row by row. */
export const getCover = async (id: string) => new Uint8Array(await invoke<number[]>('get_cover', { id }));
export const setCover = (id: string, data: Uint8Array, settings: CoverSettings) =>
  invoke<void>('set_cover', { id, data: Array.from(data), settings });
export const removeCover = (id: string) => invoke<void>('remove_cover', { id });

/** Copies a game folder into the library and returns the new game id. */
export const importGame = (source: string) => invoke<string>('import_game', { source });

/** Opens the system folder picker; null when the user cancels. */
export async function pickGameFolder(): Promise<string | null> {
  const picked = await open({ directory: true, multiple: false, title: 'Choose a game folder' });
  return typeof picked === 'string' ? picked : null;
}
