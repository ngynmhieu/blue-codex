import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { choose } from '../card';
import { fakeCard } from './card';

class Track extends EventTarget {
  readyState = 'live';
  stop = () => void (this.readyState = 'ended');
}

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('AudioContext', class { createMediaStreamDestination = () => ({ stream: { getAudioTracks: () => [new Track()] } }) });
  HTMLCanvasElement.prototype.captureStream = (() => ({ getVideoTracks: () => [new Track()] })) as never;
});
afterEach(() => vi.unstubAllGlobals());

const make = () => fakeCard(document.createElement('canvas'));

it('is chosen without asking, and the webcam next to it is not', async () => {
  const card = make();
  const devices = await card.list();
  expect(devices.video.length).toBe(2);
  const choice = choose(devices, null)!;
  expect(choice.audio).not.toBeNull();
  await card.openVideo(choice.video.id);
  expect(card.webcam()).toBe(false);
  await expect(card.openVideo('webcam')).rejects.toThrow();
  expect(card.webcam()).toBe(true);
});

it('goes away when unplugged, and comes back with a new id', async () => {
  const card = make();
  const changed = vi.fn();
  card.onChange(changed);
  const before = choose(await card.list(), null)!;
  const track = await card.openVideo(before.video.id);
  const ended = vi.fn();
  track.addEventListener('ended', ended);
  card.fail('unplug');
  expect(ended).toHaveBeenCalledTimes(1);
  expect((await card.list()).video.map((d) => d.id)).toEqual(['webcam']);
  card.fail(null);
  expect(changed).toHaveBeenCalledTimes(2);
  expect(choose(await card.list(), before)!.video.id).not.toBe(before.video.id);
});

it('refuses like Windows does', async () => {
  const card = make();
  const { video, audio } = choose(await card.list(), null)!;
  for (const [fault, name] of [['in_use', 'NotReadableError'], ['not_allowed', 'NotAllowedError']] as const) {
    card.fail(fault);
    await expect(card.openVideo(video.id)).rejects.toMatchObject({ name });
  }
  card.fail('sound');
  await expect(card.openAudio(audio!.id)).rejects.toMatchObject({ name: 'NotReadableError' });
  await expect(card.openVideo(video.id)).resolves.toBeDefined();
});

it('tells its smaller size', async () => {
  const card = make();
  card.fail('small');
  const track = await card.openVideo((await card.list()).video[1].id);
  expect(track.getSettings()).toMatchObject({ width: 1280, height: 720 });
});
