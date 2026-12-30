import { createContext } from 'svelte';
import type { DrawArt } from './paint';

/** What a paper offers the art that lies on it. */
export interface PaperContext {
  /** Puts art on the page; returns how to take it off again. Call `changed` when it must be drawn anew. */
  add(art: { el: HTMLElement; draw: DrawArt }): { changed(): void; remove(): void };
}

export const [getPaper, setPaper] = createContext<PaperContext>();
