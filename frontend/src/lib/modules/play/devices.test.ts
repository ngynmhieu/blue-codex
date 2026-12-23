import { afterEach, expect, it, vi } from 'vitest';
import { realDevices } from './devices';

const info = (kind: string, deviceId: string, label: string) => ({ kind, deviceId, label, groupId: 'g' });

function media(devices: ReturnType<typeof info>[], get = vi.fn()) {
  const stop = vi.fn();
  get.mockImplementation(async () => ({ getTracks: () => [{ stop }], getVideoTracks: () => ['video'], getAudioTracks: () => ['audio'] }));
  vi.stubGlobal('navigator', { mediaDevices: { enumerateDevices: async () => devices, getUserMedia: get, addEventListener: vi.fn(), removeEventListener: vi.fn() } });
  return { get, stop };
}
afterEach(() => vi.unstubAllGlobals());

it('leaves out the doubles that Windows calls default', async () => {
  media([info('videoinput', 'c', 'Card'), info('audioinput', 'default', 'Default - Mic'), info('audioinput', 'communications', 'Mic'), info('audioinput', 'm', 'Mic'), info('audiooutput', 'o', 'Speakers')]);
  const card = { id: 'c', label: 'Card', group: 'g' };
  expect(await realDevices().list()).toEqual({ video: [card], audio: [{ id: 'm', label: 'Mic', group: 'g' }] });
});

it('opens something only when the names are hidden, and stops it at once', async () => {
  const known = media([info('videoinput', 'c', 'Card'), info('audioinput', 'm', 'Mic')]);
  await realDevices().unlock();
  expect(known.get).not.toHaveBeenCalled();
  const hidden = media([info('videoinput', '', ''), info('audioinput', '', '')]);
  await realDevices().unlock();
  expect(hidden.get.mock.calls).toEqual([[{ video: true }], [{ audio: true }]]);
  expect(hidden.stop).toHaveBeenCalledTimes(2);
});

it('passes on only a refusal of the camera', async () => {
  const hidden = [info('videoinput', '', '')];
  const { get } = media(hidden);
  get.mockRejectedValue(new DOMException('', 'NotReadableError'));
  await expect(realDevices().unlock()).resolves.toBeUndefined();
  get.mockRejectedValue(new DOMException('', 'NotAllowedError'));
  await expect(realDevices().unlock()).rejects.toMatchObject({ name: 'NotAllowedError' });
});

it('asks for exactly the chosen devices, with the sound left as it is', async () => {
  const { get } = media([]);
  expect(await realDevices().openVideo('c')).toBe('video');
  expect(await realDevices().openAudio('s')).toBe('audio');
  expect(get.mock.calls).toEqual([
    [{ video: { deviceId: { exact: 'c' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 } } }],
    [{ audio: { deviceId: { exact: 's' }, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2 } }],
  ]);
});
