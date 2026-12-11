// Typed wrappers over backend/crates/blue-codex-app/src/commands/library.rs.
import { invoke } from '$lib/shared/api';

export interface GameSummary {
  id: string;
  title: string;
  characters: number;
  terms: number;
  scenes: number;
  /** Set when the game's files could not be read; the counts are then 0. */
  error: string | null;
}

export interface GameList {
  /** The games folder, shown when there are no games yet. */
  dir: string;
  games: GameSummary[];
}

export interface GameInfo {
  id: string;
  title: string;
  card: string;
  register: string | null;
  created: string | null;
  source_document: string | null;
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
}

export const listGames = () => invoke<GameList>('list_games');
export const getBrief = (id: string) => invoke<Brief>('get_brief', { id });
