import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { choose, openCard, type CardState } from './card';
import { CARD, CHOICE, MIC1, MIC2, PC, SOUND, Stream, Track, WEBCAM, device, fakeSource, refuse, settle } from './testCard';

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

  it('keeps "No sound" for the card it was picked for', () => {
    expect(choose(PC, { video: CARD, audio: null, silent: true })).toEqual({ video: CARD, audio: null, silent: true });
    expect(choose(PC, { video: CARD, audio: null })).toEqual({ video: CARD, audio: SOUND });
    const other = { video: device('old', 'Old card'), audio: null, silent: true };
    expect(choose(PC, other)).toEqual({ video: CARD, audio: SOUND });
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

  it('keeps trying a card that refuses, as with the Switch off', async () => {
    const f = fakeSource();
    f.source.video = refuse('NotReadableError');
    open(f);
    await settle();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(last().problem).toBe('in_use');
    f.source.video = async () => new Track('video');
    await vi.advanceTimersByTimeAsync(2000);
    expect(last().problem).toBeNull();
    expect(f.live(f.videos)).toBe(1);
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

  it('changes the sound without touching the picture', async () => {
    const f = fakeSource();
    const card = open(f);
    await settle();
    card.listen(MIC1);
    expect(f.live(f.audios)).toBe(0);
    await settle();
    expect(f.heard).toEqual([SOUND.id, MIC1.id]);
    expect(last().stream!.getTracks()).toEqual([f.videos[0], f.audios[1]]);
    card.listen(null);
    await settle();
    expect(last()).toMatchObject({ problem: null });
    expect(last().stream!.getTracks()).toEqual([f.videos[0]]);
    // It stays without sound after the card was opened again.
    card.reopen();
    await settle();
    expect([f.live(f.videos), f.live(f.audios)]).toEqual([1, 0]);
  });

  it('keeps only the sound picked last', async () => {
    const f = fakeSource();
    const answers: ((t: Track) => void)[] = [];
    f.source.audio = () => new Promise((done) => answers.push(done));
    const card = open(f);
    await settle();
    card.listen(MIC1);
    await settle();
    answers[1](new Track('audio'));
    await settle();
    answers[0](new Track('audio'));
    await settle();
    expect(f.live(f.audios)).toBe(1);
    expect(last().stream!.getTracks()[1]).toBe(f.audios[0]);
  });

  it('forgets a lost sound when another one is picked', async () => {
    const f = fakeSource();
    f.source.audio = refuse('NotReadableError');
    const card = open(f);
    await settle();
    expect(last().problem).toBe('sound_stopped');
    card.listen(null);
    expect(last().problem).toBeNull();
  });

  it('says nothing about the sound when one of two tries got it', async () => {
    const f = fakeSource();
    f.source.audio = refuse('NotReadableError');
    open(f);
    await settle();
    expect(last().problem).toBe('sound_stopped');
    let tries = 0;
    f.source.audio = async () => {
      if (++tries > 1) throw new DOMException('', 'NotReadableError');
      return new Track('audio');
    };
    f.change();
    f.change();
    await settle();
    expect(tries).toBe(2);
    expect(f.live(f.audios)).toBe(1);
    expect(last().problem).toBeNull();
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
