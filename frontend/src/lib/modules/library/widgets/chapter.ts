import { roman } from '$lib/shared/dither';

export interface ChapterName {
  /** The whole title, as the Brief has it. */
  title: string;
  /** What a covered chapter may say: "Chapter 2", without what comes after. */
  covered: string;
  /** Its number for the big mark; empty for a prologue. */
  numeral: string;
}

/** "Chapter 2: The long night" → covered "Chapter 2", numeral "II". */
export function chapterName(title: string): ChapterName {
  const covered = /^[^:–—]+/.exec(title)?.[0].trim() ?? '';
  const number = Number(/^\s*\w+\s+(\d+)/.exec(title)?.[1] ?? 0);
  // Without a number or a ":", the title itself may give the story away.
  const safe = number > 0 || /^(prologue|epilogue)/i.test(title) ? covered : 'A chapter';
  return { title, covered: safe, numeral: roman(number) };
}
