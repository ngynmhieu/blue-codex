// The fake game's checks: who talks when, what goes wrong, and what should be
// seen. Times are milliseconds from the start of a check.
import type { FakeLine, Fault } from '../api';
import type { CardFault } from './card';

const LETTER_MS = 1000 / 30;

export type Place = 'low' | 'high' | 'scene';

/** The life of one speech bubble, or of one text on the scene. */
export interface Talk {
  /** Null when the words are not in the script. */
  line: FakeLine | null;
  speaker: string;
  text: string;
  /** `scene`: narration, in centred rows with no bubble and no name. It is there at once. */
  place: Place;
  start: number;
  close: number;
  /** Stops typing for `ms` after so many letters. */
  pause?: { after: number; ms: number };
  /** Slides and fades in, and drifts while it is open. */
  moves?: boolean;
}

export interface FakeBubble {
  speaker: string;
  /** What is typed so far, with its row breaks. */
  text: string;
  place: Place;
  dx: number;
  dy: number;
  alpha: number;
}

export interface Frame {
  bubbles: FakeBubble[];
  /** Menu words and battle numbers over the scene. */
  menu: boolean;
  flash: boolean;
}

export interface Want {
  /** Talks whose Vietnamese must show, this soon after the last letter. */
  shows: { talk: Talk; within: number }[];
  /** A mark must show between these times. */
  mark?: { reason: string; from: number; to: number };
  /** Both subtitles must be on screen together. */
  together?: boolean;
  /** The wrong-script message must come, and be gone at the end. */
  message?: boolean;
  /** Messages of the page that must show: not before `from`, at the latest at `by`, gone at `to`. */
  messages?: { text: string; from: number; by: number; to: number }[];
  /** Opening must fail with a sentence that has these words. */
  openError?: string;
  /** Times the reader must start its OCR again: once per hang or error. */
  restarts: number;
  /** How long after its bubble a subtitle may still be there. */
  grace: number;
}

export interface Check {
  id: string;
  title: string;
  /** Its number in the design's list of what could break. */
  item: number;
  /** A fault of the reader. */
  fault: Fault | null;
  /** Faults of the capture card, and when each is repaired. */
  card: { fault: CardFault; from: number; to: number }[];
  /** When to press Retry. */
  retry?: number;
  ms: number;
  talks: Talk[];
  want: Want;
  frame: (t: number) => Frame;
}

/** When its last letter is typed. */
export const finished = (talk: Talk) =>
  talk.place === 'scene' ? talk.start : talk.start + talk.text.length * LETTER_MS + (talk.pause?.ms ?? 0);

function typed(talk: Talk, t: number): number {
  if (talk.place === 'scene') return talk.text.length;
  let n = Math.floor((t - talk.start) / LETTER_MS + 1e-6);
  if (talk.pause && n > talk.pause.after) {
    n = Math.max(talk.pause.after, Math.floor((t - talk.start - talk.pause.ms) / LETTER_MS + 1e-6));
  }
  return Math.min(talk.text.length, n);
}

/** Rows are broken for the whole line, so words do not jump while typing. */
export function wrap(text: string, width: number): string {
  let used = 0;
  let out = '';
  for (const word of text.split(' ')) {
    const fits = used + 1 + word.length <= width;
    out += used === 0 ? word : fits ? ` ${word}` : `\n${word}`;
    used = used === 0 || !fits ? word.length : used + 1 + word.length;
  }
  return out;
}

function bubble(talk: Talk, t: number): FakeBubble {
  const age = t - talk.start;
  const coming = talk.moves ? Math.min(1, age / 500) : 1;
  return {
    speaker: talk.speaker,
    text: wrap(talk.text, { low: 54, high: 36, scene: 60 }[talk.place]).slice(0, typed(talk, t)),
    place: talk.place,
    dx: talk.moves ? Math.round(60 * Math.sin(age / 500)) : 0,
    dy: talk.moves ? Math.round(120 * (1 - coming)) : 0,
    alpha: coming,
  };
}

const UNKNOWN = [
  'Purple elephants dance on every roof.',
  'My brother sells umbrellas in the desert.',
  'Seven green bottles fell off the wall.',
  'The train to the moon leaves at noon.',
  'Please feed the dragon after breakfast.',
  'Nobody expects a penguin in the library.',
  'Yesterday I forgot how to whistle.',
  'The mayor painted his bicycle orange.',
];

export function checks(lines: FakeLine[]): Check[] {
  const say = (n: number, start: number, close: number, more: Partial<Talk> = {}): Talk => {
    const line = lines[n];
    return { line, speaker: line.speaker, text: line.en, place: line.plain ? 'scene' : 'low', start, close, ...more };
  };
  const unknown = (n: number, start: number, close: number): Talk => ({
    line: null, speaker: 'Cook', text: UNKNOWN[n], place: 'low', start, close,
  });
  const soon = (talk: Talk, within = 1000) => ({ talk, within });

  function check(
    id: string, item: number, title: string, talks: Talk[], want: Partial<Want>,
    more: { fault?: Fault; menu?: boolean; flash?: number; ms?: number; card?: Check['card']; retry?: number } = {},
  ): Check {
    const { fault = null, menu = false, flash, card = [], retry } = more;
    return {
      id, item, title, fault, card, retry, talks,
      ms: more.ms ?? Math.max(...talks.map((k) => k.close)) + 2000,
      want: { shows: [], restarts: fault === 'hang' || fault === 'error' ? 1 : 0, grace: 1400, ...want },
      frame: (t) => ({
        bubbles: talks.filter((k) => t >= k.start && t < k.close).map((k) => bubble(k, t)),
        menu,
        flash: flash !== undefined && t >= flash && t < flash + 200,
      }),
    };
  }

  /** A line, the card's fault, and another line that must be read as before. */
  function broken(
    id: string, item: number, title: string, card: Check['card'], messages: Want['messages'], then: number, retry?: number,
  ): Check {
    const [before, after] = [say(0, 300, 4000), say(6, then, then + 4000)];
    return check(id, item, title, [before, after], { shows: [soon(before), soon(after)], messages }, { card, retry });
  }
  const LOST = 'Capture card disconnected.';
  const STOPPED = 'The picture stopped.';

  const plain = say(0, 300, 4000);
  const rows = say(2, 300, 5500);
  const [first, next] = [say(5, 300, 3200), say(6, 3200, 6800)];
  const [no1, no2] = [say(3, 300, 2500), say(14, 2500, 8500)];
  const inMenu = say(0, 3500, 7000);
  const split = lines[1].en.indexOf('. ') + 1;
  const paused = say(1, 300, 6000, { pause: { after: split, ms: 1000 } });
  const [one, two] = [say(5, 300, 6000, { place: 'high' }), say(7, 1800, 6000)];
  const moving = say(8, 300, 4000, { moves: true });
  const flashed = say(9, 300, 5000);
  const no = say(3, 300, 2500);
  const [cut, after] = [say(4, 300, 460), say(6, 800, 4500)];
  const [early, then] = [say(10, 300, 1400), say(11, 1700, 5000)];
  const strange = unknown(0, 300, 5000);
  const empty = say(13, 300, 5000);
  const strangers = UNKNOWN.map((_, n) => unknown(n, 300 + n * 2400, 2400 + n * 2400));
  const known = say(0, 19700, 23500);
  const [slowA, slowB] = [say(0, 300, 5000), say(5, 5500, 9500)];
  const struck = () => [say(0, 300, 2600), say(6, 2900, 7000)];
  const told = say(15, 300, 6000);
  const [title, answer] = [say(16, 300, 3000), say(7, 3000, 6500)];
  const [hung, failed] = [struck(), struck()];

  return [
    check('plain', 13, 'A plain line', [plain], { shows: [soon(plain)] }),
    check('rows', 13, 'A line of two rows', [rows], { shows: [soon(rows)] }),
    check('next', 34, 'The next line in the same box', [first, next], { shows: [soon(first), soon(next)] }),
    check('same_start', 34, 'A short line, then a long one that starts like it', [no1, no2], { shows: [soon(no1, 1200), soon(no2)] }),
    check('pause', 14, 'A pause in the middle of a line', [paused], { shows: [soon(paused)] }),
    check('two', 16, 'Two bubbles at once', [one, two], { shows: [soon(one), soon(two)], together: true }),
    check('menu', 17, 'Menus and battle numbers, then a line', [inMenu], { shows: [soon(inMenu)] }, { menu: true }),
    check('narration', 17, 'Narration on the scene, with a flash', [told], { shows: [soon(told)], grace: 2600 }, { flash: 3000 }),
    check('narration_then_line', 17, 'A title on the scene, then a line', [title, answer], { shows: [soon(title), soon(answer)], grace: 2600 }),
    check('moving', 18, 'A bubble that fades in and moves', [moving], { shows: [soon(moving)] }),
    check('flash', 19, 'A bright flash over the text', [flashed], { shows: [soon(flashed)] }, { flash: 3000 }),
    check('short', 24, 'A very short line', [no], { shows: [soon(no, 1200)] }),
    check('cut', 24, 'A line cut off at its first word', [cut, after], { shows: [soon(after)] }),
    check('early', 15, 'The button pressed too early', [early, then], { shows: [soon(then)] }),
    check('unknown', 26, 'A line that is not in the script', [strange], {
      mark: { reason: 'not_found', from: finished(strange) + 1000, to: finished(strange) + 2000 },
    }),
    check('untranslated', 30, 'A line with no Vietnamese yet', [empty], {
      mark: { reason: 'not_translated', from: finished(empty) + 1000, to: finished(empty) + 2000 },
    }),
    check('wrong_script', 23, 'Eight unknown lines, then a known one', [...strangers, known], { shows: [soon(known)], message: true }),
    check('slow', 12, 'Slow reading', [slowA, slowB], { shows: [soon(slowA, 2200), soon(slowB, 2200)], grace: 2600 }, { fault: 'slow' }),
    check('hang', 11, 'Reading hangs once', hung, { shows: [soon(hung[1], 1500)], grace: 2600 }, { fault: 'hang' }),
    check('error', 11, 'Reading fails once', failed, { shows: [soon(failed[1], 1500)] }, { fault: 'error' }),
    check('no_english', 9, 'Windows has no English', [], { openError: 'add English' }, { fault: 'no_english', ms: 0 }),

    broken('unplug', 1, 'The card is unplugged', [{ fault: 'unplug', from: 4500, to: 8500 }], [{ text: LOST, from: 4500, by: 5000, to: 9500 }], 10_000),
    broken('replug', 3, 'Unplugged three times, with a webcam there', [
      { fault: 'unplug', from: 4500, to: 4800 }, { fault: 'unplug', from: 5000, to: 5100 }, { fault: 'unplug', from: 5200, to: 7500 },
    ], [{ text: LOST, from: 4500, by: 5700, to: 8500 }], 9000),
    broken('in_use', 2, 'Another program takes the card', [{ fault: 'in_use', from: 4500, to: 11_000 }], [
      { text: LOST, from: 4500, by: 5000, to: 10_000 }, { text: 'The card does not send its picture.', from: 6500, by: 10_000, to: 12_300 },
    ], 12_500, 11_500),
    broken('not_allowed', 4, 'Windows refuses the camera', [{ fault: 'not_allowed', from: 4500, to: 8000 }], [
      { text: LOST, from: 4500, by: 99_999, to: 6000 }, { text: 'Windows does not let Blue Codex', from: 4500, by: 7000, to: 9300 },
    ], 9500, 8500),
    broken('freeze', 5, 'The picture freezes', [{ fault: 'freeze', from: 4500, to: 11_000 }], [{ text: STOPPED, from: 8000, by: 10_000, to: 12_000 }], 12_500),
    broken('black', 6, 'The Switch sleeps', [{ fault: 'black', from: 4500, to: 9500 }], [{ text: 'No picture from the Switch.', from: 7000, by: 8500, to: 10_300 }], 10_500),
    broken('sound', 42, 'The sound is lost', [{ fault: 'sound', from: 4500, to: 8000 }], [{ text: 'The sound stopped.', from: 4500, by: 5300, to: 9000 }], 9500),
    broken('small', 7, 'A picture of 1280×720', [{ fault: 'small', from: 0, to: 99_999 }], [{ text: 'The card sends 1280×720', from: 0, by: 2000, to: 14_500 }], 11_000),
  ];
}
