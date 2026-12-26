// The capture card: which device it is, opening it, and getting it back when it
// goes away. This file knows nothing about the page or the browser's device
// API; `devices.ts` is the real CardSource, `fake/card.ts` the fake one.
// See docs/adr/0029-the-window-owns-the-card.md.

export interface Device {
  id: string;
  /** Empty until the app has been allowed to use the camera. */
  label: string;
  /** Devices in one box may share this. */
  group: string;
}

export interface Devices {
  video: Device[];
  audio: Device[];
}

export interface CardSource {
  /** Makes the device names visible. Nothing it opens is ever shown. */
  unlock(): Promise<void>;
  list(): Promise<Devices>;
  openVideo(id: string): Promise<MediaStreamTrack>;
  openAudio(id: string): Promise<MediaStreamTrack>;
  /** Calls `run` when a device comes or goes; returns the function that stops it. */
  onChange(run: () => void): () => void;
}

export interface Choice {
  video: Device;
  /** Null: no sound device belongs to the card. */
  audio: Device | null;
  /** The user picked "No sound" for this card. */
  silent?: boolean;
}

export type Problem = 'disconnected' | 'in_use' | 'not_allowed' | 'stopped' | 'sound_stopped';

export interface CardState {
  /** The picture, with the sound once that is open. */
  stream: MediaStream | null;
  problem: Problem | null;
  size: { width: number; height: number } | null;
}

export const FULL = { width: 1920, height: 1080 };
/** How often to look for a card that went away. */
export const LOOK_EVERY_MS = 2000;
/** A card that is back may refuse to open for a moment. */
const TRIES_AFTER_LOSS = 3;
/** Sound that ends again this soon after opening is not opened again. */
const SOUND_LASTED_MS = 5000;

/** The device itself, or the same one after Windows gave it a new id. */
export const same = (devices: Device[], wanted: Device) =>
  devices.find((d) => d.id === wanted.id) ?? devices.find((d) => d.label && d.label === wanted.label);

/** The browser adds the USB number to a name: "UGREEN 25854 (3188:1000)". */
export const plainName = (device: Device) => device.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '');

const isCard = (d: Device) => /25854|capture|hdmi/i.test(d.label) && !/camera|webcam/i.test(d.label);

/** The card to open, or null when only the user can tell. Never a guess. */
export function choose(devices: Devices, saved: Choice | null): Choice | null {
  const cards = devices.video.filter(isCard);
  const video = (saved && same(devices.video, saved.video)) ?? (cards.length === 1 ? cards[0] : null);
  if (!video) return null;
  if (saved?.silent && video === same(devices.video, saved.video)) return { video, audio: null, silent: true };
  const audio = (saved?.audio && same(devices.audio, saved.audio)) || soundOf(video, devices.audio);
  return { video, audio };
}

/** The sound input that belongs to a card. */
export function soundOf(video: Device, audio: Device[]): Device | null {
  const name = plainName(video);
  return audio.find((d) => d.group && d.group === video.group) ?? audio.find((d) => name && d.label.includes(name)) ?? null;
}

const PROBLEMS: Record<string, Problem> = {
  NotReadableError: 'in_use',
  AbortError: 'in_use',
  NotAllowedError: 'not_allowed',
  NotFoundError: 'disconnected',
  OverconstrainedError: 'disconnected',
};
const problemOf = (e: unknown): Problem => PROBLEMS[(e as DOMException | null)?.name ?? ''] ?? 'stopped';

export interface Card {
  /** Opens what does not work: only the sound, if the picture is fine. */
  retry(): void;
  /** Closes the card and opens it again. */
  reopen(): void;
  /** Another sound for the same picture; null for none. */
  listen(sound: Device | null): void;
  close(): void;
}

/** Opens the card and keeps it open. Every change is told to `onState`. */
export function openCard(source: CardSource, choice: Choice, onState: (state: CardState) => void): Card {
  // Every try has a number. What an older try still brings is closed at once.
  let current = 0;
  let busy = false;
  let closed = false;
  let video: MediaStreamTrack | null = null;
  let audio: MediaStreamTrack | null = null;
  /** The sound that is wanted. */
  let sound = choice.audio;
  let stream: MediaStream | null = null;
  let problem: Problem | null = null;
  let size: CardState['size'] = null;
  let looking: ReturnType<typeof setInterval> | undefined;
  let tries = 0;

  const tell = () => onState({ stream, problem, size });

  function drop() {
    for (const track of [video, audio]) track?.stop();
    video = audio = stream = null;
  }

  function stopLooking() {
    clearInterval(looking);
    looking = undefined;
    tries = 0;
  }

  function fail(why: Problem) {
    current++;
    busy = false;
    drop();
    const returning = problem === 'disconnected' && why !== 'not_allowed' && (why === 'disconnected' || ++tries < TRIES_AFTER_LOSS);
    problem = returning ? 'disconnected' : why;
    // A card that refuses may only wait for the Switch, so that is tried again too.
    if (problem !== 'disconnected' && problem !== 'in_use') stopLooking();
    else looking ??= setInterval(() => void (busy || open()), LOOK_EVERY_MS);
    tell();
  }

  async function open() {
    const mine = ++current;
    busy = true;
    drop();
    try {
      const devices = await source.list();
      if (mine !== current) return;
      const device = same(devices.video, choice.video);
      if (!device) return fail('disconnected');
      const track = await source.openVideo(device.id);
      if (mine !== current) return track.stop();
      video = track;
      track.addEventListener('ended', () => void (video === track && fail('disconnected')));
      if (track.readyState === 'ended') return fail('disconnected');
      await askForFullSize(track);
      if (mine !== current) return;
      const { width = 0, height = 0 } = track.getSettings();
      size = { width, height };
      stream = new MediaStream([track]);
      problem = null;
      busy = false;
      stopLooking();
      tell();
    } catch (e) {
      if (mine === current) fail(problemOf(e));
      return;
    }
    if (sound) void openSound(sound);
  }

  async function openSound(wanted: Device) {
    const mine = current;
    /** The card was opened again, or another sound was picked. */
    const old = () => mine !== current || wanted !== sound;
    const failed = () => {
      // Another try, running at the same time, got the sound.
      if (audio) return;
      problem = 'sound_stopped';
      tell();
    };
    try {
      const device = same((await source.list()).audio, wanted);
      if (old()) return;
      if (!device) return failed();
      const track = await source.openAudio(device.id);
      // Two tries may run at once when devices come and go; one track is enough.
      if (old() || audio) return track.stop();
      audio = track;
      const began = performance.now();
      track.addEventListener('ended', () => {
        if (audio !== track) return;
        stream?.removeTrack(track);
        audio = null;
        if (performance.now() - began > SOUND_LASTED_MS) void openSound(wanted);
        else failed();
      });
      stream?.addTrack(track);
      problem = null;
      tell();
    } catch {
      if (!old()) failed();
    }
  }

  function retry() {
    if (stream && problem === 'sound_stopped' && sound) void openSound(sound);
    else reopen();
  }

  function reopen() {
    if (closed) return;
    if (stream) {
      // The old picture is over now, not when the new one is there.
      drop();
      problem = null;
      tell();
    }
    void open();
  }

  const stopWatching = source.onChange(() => {
    if ((problem === 'disconnected' || problem === 'in_use') && !busy) reopen();
    else if (problem === 'sound_stopped') retry();
  });

  void open();
  return {
    retry,
    reopen,
    listen(next) {
      sound = next;
      if (audio) {
        stream?.removeTrack(audio);
        audio.stop();
        audio = null;
      }
      if (problem === 'sound_stopped') problem = null;
      tell();
      if (stream && sound) void openSound(sound);
    },
    close() {
      closed = true;
      current++;
      stopLooking();
      stopWatching();
      drop();
    },
  };
}

/** A card may start with a smaller picture and still have the full one. */
async function askForFullSize(track: MediaStreamTrack) {
  const { width = 0, height = 0 } = track.getSettings();
  if (width >= FULL.width && height >= FULL.height) return;
  try {
    await track.applyConstraints({ width: { exact: FULL.width }, height: { exact: FULL.height } });
  } catch {
    // It has no larger picture. The page tells the user its size.
  }
}
