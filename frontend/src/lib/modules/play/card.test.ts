import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { choose, openCard, type CardSource, type CardState, type Choice, type Device, type Devices } from './card';

const device = (id: string, label: string, group = id): Device => ({ id, label, group });
const CARD = device('c', 'UGREEN 25854 (3188:1000)', 'g1');
const WEBCAM = device('w', 'UGREEN Camera 4K (2bdf:0001)', 'g2');
const SOUND = device('s', 'Digital Audio Interface (UGREEN 25854) (3188:1000)', 'g3');
const MIC1 = device('m1', 'Microphone (UGREEN Camera Audio)', 'g2');
const MIC2 = device('m2', 'Microphone (MCHOSE V9 Turbo+)', 'g4');
const PC: Devices = { video: [WEBCAM, CARD], audio: [MIC1, MIC2, SOUND] };

describe('choose', () => {
  it('finds the card and its sound among other devices', () => {
    expect(choose(PC, null)).toEqual({ video: CARD, audio: SOUND });
  });

  it('asks when there is only a webcam, two cards, or no names', () => {
    expect(choose({ video: [WEBCAM], audio: [MIC1] }, null)).toBeNull();
    expect(choose({ video: [CARD, device('d', 'HDMI Capture')], audio: [] }, null)).toBeNull();
    expect(choose({ video: [device('x', '')], audio: [device('y', '')] }, null)).toBeNull();
  });

  it('keeps the saved choice, by id and then by name', () => {
    expect(choose(PC, { video: WEBCAM, audio: MIC1 })).toEqual({ video: WEBCAM, audio: MIC1 });
    const renamed = { video: { ...CARD, id: 'old' }, audio: { ...SOUND, id: 'old' } };
    expect(choose(PC, renamed)).toEqual({ video: CARD, audio: SOUND });
  });

  it('never takes a saved device without a name for another one without a name', () => {
    const blank = device('x', '');
    expect(choose({ video: [blank], audio: [] }, { video: device('old', ''), audio: null })).toBeNull();
  });

  it('never picks a microphone that does not belong to the card', () => {
    expect(choose({ video: [CARD], audio: [MIC1, MIC2] }, null)).toEqual({ video: CARD, audio: null });
    const grouped = device('m3', 'Line in', 'g1');
    expect(choose({ video: [CARD], audio: [MIC2, grouped] }, null)?.audio).toEqual(grouped);
  });
});

class Track extends EventTarget {
  readyState = 'live';
  applied: unknown[] = [];
  constructor(public kind: 'video' | 'audio', public size = { width: 1920, height: 1080 }, public grows = false) {
    super();
  }
  getSettings = () => this.size;
  applyConstraints = async (wish: unknown) => {
    this.applied.push(wish);
    if (!this.grows) throw new DOMException('', 'OverconstrainedError');
    this.size = { width: 1920, height: 1080 };
  };
  stop() {
    this.readyState = 'ended';
  }
  /** What the browser does when the device goes away. */
  die() {
    this.readyState = 'ended';
    this.dispatchEvent(new Event('ended'));
  }
}

class Stream {
  constructor(public tracks: Track[]) {}
  addTrack = (t: Track) => void this.tracks.push(t);
  removeTrack = (t: Track) => void (this.tracks = this.tracks.filter((x) => x !== t));
  getTracks = () => this.tracks;
}

/** A card whose every answer the test controls. */
interface Fake extends CardSource {
  devices: Devices;
  video: () => Promise<Track>;
  audio: () => Promise<Track>;
}

function fakeSource() {
  const videos: Track[] = [];
  const audios: Track[] = [];
  const opened: string[] = [];
  let changed = () => {};
  const source: Fake = {
    devices: PC,
    video: async () => new Track('video'),
    audio: async () => new Track('audio'),
    unlock: async () => {},
    list: async () => source.devices,
    openVideo: async (id: string) => {
      opened.push(id);
      const track = await source.video();
      videos.push(track);
      return track as unknown as MediaStreamTrack;
    },
    openAudio: async () => {
      const track = await source.audio();
      audios.push(track);
      return track as unknown as MediaStreamTrack;
    },
    onChange: (run: () => void) => {
      changed = run;
      return () => (changed = () => {});
    },
  };
  const live = (tracks: Track[]) => tracks.filter((t) => t.readyState === 'live').length;
  return { source, videos, audios, opened, live, change: () => changed() };
}

const CHOICE: Choice = { video: CARD, audio: SOUND };
const settle = () => vi.advanceTimersByTimeAsync(0);
const refuse = (name: string) => () => Promise.reject(new DOMException('', name));

describe('openCard', () => {
  let states: CardState[];
  const last = () => states.at(-1)!;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('MediaStream', Stream);
    states = [];
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const open = (f: ReturnType<typeof fakeSource>, choice = CHOICE) => openCard(f.source, choice, (s) => states.push(s));

  it('gives the picture with its sound and size', async () => {
    const f = fakeSource();
    open(f);
    await settle();
    expect(last()).toMatchObject({ problem: null, size: { width: 1920, height: 1080 } });
    expect(last().stream!.getTracks()).toEqual([f.videos[0], f.audios[0]]);
    expect(f.opened).toEqual(['c']);
  });

  it('shows the picture before the sound is ready, and without any sound device', async () => {
    const f = fakeSource();
    f.source.audio = () => new Promise(() => {});
    open(f);
    await settle();
    expect(last().stream!.getTracks()).toEqual([f.videos[0]]);
    open(f, { video: CARD, audio: null });
    await settle();
    expect(last()).toMatchObject({ problem: null });
  });

  it.each([
    ['NotReadableError', 'in_use'],
    ['AbortError', 'in_use'],
    ['NotAllowedError', 'not_allowed'],
    ['OddError', 'stopped'],
    ['NotFoundError', 'disconnected'],
  ])('%s means %s', async (name, problem) => {
    const f = fakeSource();
    f.source.video = refuse(name);
    open(f);
    await settle();
    expect(last()).toMatchObject({ stream: null, problem });
  });

  it('opens again on retry', async () => {
    const f = fakeSource();
    f.source.video = refuse('NotReadableError');
    const card = open(f);
    await settle();
    f.source.video = async () => new Track('video');
    card.retry();
    await settle();
    expect(last()).toMatchObject({ problem: null });
    expect(last().stream).not.toBeNull();
  });

  it('comes back by itself after an unplug, even with a new id', async () => {
    const f = fakeSource();
    open(f);
    await settle();
    f.source.devices = { video: [WEBCAM], audio: [MIC1] };
    f.videos[0].die();
    await settle();
    expect(last()).toMatchObject({ stream: null, problem: 'disconnected' });
    expect(f.live(f.audios)).toBe(0);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(f.opened).toEqual(['c']);
    f.source.devices = { video: [WEBCAM, { ...CARD, id: 'new' }], audio: [SOUND] };
    await vi.advanceTimersByTimeAsync(2000);
    expect(last()).toMatchObject({ problem: null });
    expect(f.opened).toEqual(['c', 'new']);
  });

  it('looks at once when Windows reports a new device', async () => {
    const f = fakeSource();
    open(f);
    await settle();
    f.videos[0].die();
    f.change();
    await settle();
    expect(last()).toMatchObject({ problem: null });
  });

  it('keeps looking when the card is back but not ready yet', async () => {
    const f = fakeSource();
    open(f);
    await settle();
    f.source.video = refuse('NotReadableError');
    f.videos[0].die();
    await vi.advanceTimersByTimeAsync(2000);
    expect(last().problem).toBe('disconnected');
    await vi.advanceTimersByTimeAsync(6000);
    expect(last().problem).toBe('in_use');
  });

  it('stops a picture that arrives after close', async () => {
    const f = fakeSource();
    let give = (_: Track) => {};
    f.source.video = () => new Promise((done) => (give = done));
    const card = open(f);
    await settle();
    card.close();
    const before = states.length;
    give(new Track('video'));
    await settle();
    expect(f.live(f.videos)).toBe(0);
    expect(states.length).toBe(before);
  });

  it('ends with one picture after quick unplugs', async () => {
    const f = fakeSource();
    const waiting: ((t: Track) => void)[] = [];
    f.source.video = () => new Promise((done) => waiting.push(done));
    const card = open(f);
    await settle();
    for (let n = 0; n < 3; n++) {
      card.reopen();
      f.change();
      await settle();
    }
    waiting.forEach((give) => give(new Track('video')));
    await settle();
    expect(f.live(f.videos)).toBe(1);
    f.source.video = async () => new Track('video');
    for (let n = 0; n < 3; n++) {
      f.videos.find((t) => t.readyState === 'live')!.die();
      f.change();
      await settle();
    }
    expect([f.live(f.videos), f.live(f.audios)]).toEqual([1, 1]);
    expect(last().problem).toBeNull();
    card.close();
    expect([f.live(f.videos), f.live(f.audios)]).toEqual([0, 0]);
  });

  it('opens lost sound again without touching the picture', async () => {
    const f = fakeSource();
    const card = open(f);
    await vi.advanceTimersByTimeAsync(20_000);
    f.audios[0].die();
    await settle();
    expect(last().problem).toBeNull();
    expect(last().stream!.getTracks()).toEqual([f.videos[0], f.audios[1]]);
    f.source.audio = refuse('NotReadableError');
    await vi.advanceTimersByTimeAsync(20_000);
    f.audios[1].die();
    await settle();
    expect(last().problem).toBe('sound_stopped');
    expect(last().stream!.getTracks()).toEqual([f.videos[0]]);
    f.source.audio = async () => new Track('audio');
    card.retry();
    await settle();
    expect(last().problem).toBeNull();
    expect(f.videos.length).toBe(1);
  });

  it('does not open sound for ever when it keeps ending', async () => {
    const f = fakeSource();
    f.source.audio = async () => {
      const track = new Track('audio');
      setTimeout(() => track.die(), 10);
      return track;
    };
    open(f);
    await vi.advanceTimersByTimeAsync(1000);
    expect(last().problem).toBe('sound_stopped');
    expect(f.audios.length).toBeLessThan(4);
  });

  it('asks once more for the full size, and tells the real one', async () => {
    for (const [grows, size] of [[true, { width: 1920, height: 1080 }], [false, { width: 1280, height: 720 }]] as const) {
      const f = fakeSource();
      const track = new Track('video', { width: 1280, height: 720 }, grows);
      f.source.video = async () => track;
      open(f);
      await settle();
      expect(track.applied).toEqual([{ width: { exact: 1920 }, height: { exact: 1080 } }]);
      expect(last()).toMatchObject({ problem: null, size });
    }
  });
});
