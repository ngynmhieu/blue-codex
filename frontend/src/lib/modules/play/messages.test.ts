import { describe, expect, it } from 'vitest';
import { messageFor, type Situation } from './messages';

const FINE: Situation = { card: null, picture: 'ok', reader: null, wrongScript: false, size: { width: 1920, height: 1080 } };
const text = (change: Partial<Situation>) => messageFor({ ...FINE, ...change })?.text;
const retry = (change: Partial<Situation>) => messageFor({ ...FINE, ...change })?.retry;

describe('messageFor', () => {
  it('says nothing when all is well', () => {
    expect(messageFor(FINE)).toBeNull();
    expect(messageFor({ ...FINE, size: null })).toBeNull();
    expect(messageFor({ ...FINE, size: { width: 0, height: 0 } })).toBeNull();
  });

  it('has one sentence for each fault, and Retry where it helps', () => {
    expect(text({ card: 'disconnected' })).toBe('Capture card disconnected. Looking for it…');
    expect(text({ card: 'in_use' })).toBe('The card does not send its picture. Turn on the Switch, and close any other program that uses the card (OBS, for example).');
    expect(text({ card: 'not_allowed' })).toBe(
      'Windows does not let Blue Codex use the card. In Windows Settings, open Privacy & security, Camera, and allow desktop apps. Do the same under Microphone.',
    );
    expect(text({ card: 'stopped' })).toBe('The picture stopped.');
    expect(text({ picture: 'frozen' })).toBe('The picture stopped.');
    expect(text({ picture: 'no_picture' })).toBe('No picture from the Switch.');
    expect(text({ reader: 'Subtitles stopped.' })).toBe('Subtitles stopped.');
    expect(text({ wrongScript: true })).toBe("These lines are not in this game's text. Is this the right game?");
    expect(text({ card: 'sound_stopped' })).toBe('The sound stopped.');
    expect(text({ size: { width: 1280, height: 720 } })).toBe(
      'The card sends 1280×720, not 1920×1080. Subtitles may be missed. If the colours look pale, turn HDR off on the Switch.',
    );
    for (const s of [{ card: 'in_use' }, { card: 'not_allowed' }, { card: 'stopped' }, { card: 'sound_stopped' }, { picture: 'frozen' }] as const) {
      expect(retry(s)).toBe(true);
    }
    for (const s of [{ card: 'disconnected' }, { picture: 'no_picture' }, { reader: 'x' }] as const) expect(retry(s)).toBe(false);
  });

  it('shows the most important one: card, picture, reader, sound, size', () => {
    const all: Situation = { card: 'in_use', picture: 'frozen', reader: 'Reader.', wrongScript: true, size: { width: 640, height: 480 } };
    expect(messageFor(all)?.text).toContain('does not send its picture');
    expect(messageFor({ ...all, card: 'sound_stopped' })?.text).toBe('The picture stopped.');
    expect(messageFor({ ...all, card: 'sound_stopped', picture: 'ok' })?.text).toBe('Reader.');
    expect(messageFor({ ...all, card: 'sound_stopped', picture: 'ok', reader: null })?.text).toContain('right game');
    expect(messageFor({ ...all, card: 'sound_stopped', picture: 'ok', reader: null, wrongScript: false })?.text).toBe('The sound stopped.');
  });
});
