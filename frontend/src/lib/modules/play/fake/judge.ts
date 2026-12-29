// Compares what the reader answered with what the fake game acted out.
import type { Reading } from '../api';
import { finished, type Check } from './scenario';

export interface Run {
  /** When each answer arrived. */
  readings: { t: number; reading: Reading }[];
  /** Reads that failed. */
  errors: string[];
  /** Why the reader would not open, if it did not. */
  openError: string | null;
  /** What the page's message said, about ten times a second. */
  messages?: { t: number; text: string | null }[];
  /** The webcam was opened. */
  webcam?: boolean;
}

export interface Result {
  pass: boolean;
  /** The first thing that went wrong. */
  why: string;
  /** From each last letter to its subtitle. */
  delays_ms: number[];
}

const at = (t: number) => `at ${(t / 1000).toFixed(1)} s`;

export function judge(check: Check, run: Run): Result {
  const { want, talks } = check;
  const { readings, errors, openError } = run;
  const wrong: string[] = [];
  const delays_ms: number[] = [];

  if (want.openError) {
    if (!openError?.includes(want.openError)) wrong.push('The missing English was not reported.');
    return { pass: !wrong.length, why: wrong[0] ?? '', delays_ms };
  }
  if (openError) return { pass: false, why: openError, delays_ms };
  if (!readings.length) return { pass: false, why: 'Nothing was read.', delays_ms };

  wrong.push(...errors);
  if (run.webcam) wrong.push('The webcam was opened.');
  const { restarts } = readings.at(-1)!.reading;
  if (restarts !== want.restarts) wrong.push(`The reader restarted ${restarts} times, not ${want.restarts}.`);

  for (const { t, reading } of readings) {
    if (reading.problem) wrong.push(reading.problem);
    const { subtitles, marks, wrong_script } = reading.view;
    // A subtitle may be the first sentences of a line that is still typing.
    const talkOf = (text: string) =>
      talks.filter((k) => text && k.line?.vi.startsWith(text) && t >= k.start && t <= k.close + want.grace).at(-1);
    const shown = subtitles.map((s) => ({ s, talk: talkOf(s.text) }));
    if (shown.some((x) => !x.talk)) wrong.push(`A wrong or old subtitle ${at(t)}.`);
    const newest = Math.max(...shown.map((x) => x.talk?.start ?? 0));
    if (shown.some((x) => x.talk && x.s.older !== x.talk.start < newest)) wrong.push(`The wrong subtitle counts as the older one ${at(t)}.`);
    if (shown.some((x) => x.talk?.line?.plain && x.s.speaker)) wrong.push(`Narration has a name ${at(t)}.`);
    if (shown.some((x) => x.talk?.place === 'scene' && t > x.talk.close && x.talk.start < newest)) wrong.push(`Narration stayed next to the line after it ${at(t)}.`);
    if (marks.some((m) => m.reason !== want.mark?.reason) && !want.message) wrong.push(`A mark that does not belong ${at(t)}.`);
    if (wrong_script && !want.message) wrong.push(`The wrong-script message ${at(t)}.`);
  }

  for (const { talk, within } of want.shows) {
    const vi = talk.line!.vi;
    const has = ({ reading }: Run['readings'][number]) => reading.view.subtitles.some((s) => s.text === vi);
    const mine = readings.filter((r) => r.t >= talk.start && r.t <= talk.close + want.grace);
    const first = mine.findIndex(has);
    if (first < 0) {
      wrong.push(`The line by ${talk.speaker} was never shown.`);
      continue;
    }
    const delay = Math.round(mine[first].t - finished(talk));
    delays_ms.push(delay);
    if (delay > within) wrong.push(`A subtitle came ${delay} ms after its last letter.`);
    const gap = mine.slice(first).find((r) => r.t < talk.close && !has(r));
    if (gap) wrong.push(`A subtitle disappeared ${at(gap.t)}.`);
  }

  const said = run.messages ?? [];
  const of = (text: string) => want.messages?.find((m) => text.startsWith(m.text));
  for (const { t, text } of want.messages ? said : []) {
    if (!text) continue;
    const message = of(text);
    if (!message) wrong.push(`The page said "${text}" ${at(t)}.`);
    else if (t < message.from) wrong.push(`"${message.text}" came too early, ${at(t)}.`);
    else if (t > message.to) wrong.push(`"${message.text}" was still there ${at(t)}.`);
  }
  for (const message of want.messages ?? []) {
    const first = said.find((m) => m.text?.startsWith(message.text));
    // A message that may come at any time may also be too short to be seen.
    if (!first && message.by < check.ms) wrong.push(`The page never said "${message.text}"`);
    else if (first && first.t > message.by) wrong.push(`"${message.text}" came ${at(first.t)}.`);
  }

  if (want.mark) {
    const first = readings.find((r) => r.reading.view.marks.length);
    if (!first) wrong.push('No mark was shown.');
    else if (first.t < want.mark.from || first.t > want.mark.to) wrong.push(`The mark came ${at(first.t)}.`);
  }
  if (want.together && !readings.some((r) => r.reading.view.subtitles.length === 2)) wrong.push('Never two subtitles together.');
  if (want.message) {
    if (!readings.some((r) => r.reading.view.wrong_script)) wrong.push('The wrong-script message never came.');
    if (readings.at(-1)!.reading.view.wrong_script) wrong.push('The wrong-script message stayed.');
  }
  return { pass: !wrong.length, why: wrong[0] ?? '', delays_ms };
}
