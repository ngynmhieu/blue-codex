// What Play says when something is wrong: one sentence at a time, the most
// important one first.
import { FULL, type CardState, type Problem } from './card';
import type { Watched } from './watch';

export interface Situation {
  card: Problem | null;
  picture: Watched;
  /** A sentence about the reader. */
  reader: string | null;
  wrongScript: boolean;
  size: CardState['size'];
}

export interface Message {
  text: string;
  /** Retry helps. */
  retry: boolean;
}

export const NOT_ALLOWED =
  'Windows does not let Blue Codex use the card. In Windows Settings, open Privacy & security, Camera, and allow desktop apps. Do the same under Microphone.';

const CARD: Record<Problem, Message> = {
  disconnected: { text: 'Capture card disconnected. Looking for it…', retry: false },
  in_use: { text: 'The card does not send its picture. Turn on the Switch, and close any other program that uses the card (OBS, for example).', retry: true },
  not_allowed: { text: NOT_ALLOWED, retry: true },
  stopped: { text: 'The picture stopped.', retry: true },
  sound_stopped: { text: 'The sound stopped.', retry: true },
};

export function messageFor({ card, picture, reader, wrongScript, size }: Situation): Message | null {
  if (card && card !== 'sound_stopped') return CARD[card];
  if (picture === 'frozen') return CARD.stopped;
  if (picture === 'no_picture') return { text: 'No picture from the Switch.', retry: false };
  if (reader) return { text: reader, retry: false };
  if (wrongScript) return { text: "These lines are not in this game's text. Is this the right game?", retry: false };
  if (card) return CARD[card];
  if (size?.width && (size.width !== FULL.width || size.height !== FULL.height)) {
    const text = `The card sends ${size.width}×${size.height}, not ${FULL.width}×${FULL.height}. Subtitles may be missed. If the colours look pale, turn HDR off on the Switch.`;
    return { text, retry: false };
  }
  return null;
}
