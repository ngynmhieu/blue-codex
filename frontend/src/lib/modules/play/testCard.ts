// A capture card for tests: the PC's real device list, and tracks the test controls.
import { vi } from 'vitest';
import type { CardSource, Choice, Device, Devices } from './card';

export const device = (id: string, label: string, group = id): Device => ({ id, label, group });
export const CARD = device('c', 'UGREEN 25854 (3188:1000)', 'g1');
export const WEBCAM = device('w', 'UGREEN Camera 4K (2bdf:0001)', 'g2');
export const SOUND = device('s', 'Digital Audio Interface (UGREEN 25854) (3188:1000)', 'g3');
export const MIC1 = device('m1', 'Microphone (UGREEN Camera Audio)', 'g2');
export const MIC2 = device('m2', 'Microphone (MCHOSE V9 Turbo+)', 'g4');
export const PC: Devices = { video: [WEBCAM, CARD], audio: [MIC1, MIC2, SOUND] };

export class Track extends EventTarget {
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

export class Stream {
  constructor(public tracks: Track[]) {}
  addTrack = (t: Track) => void this.tracks.push(t);
  removeTrack = (t: Track) => void (this.tracks = this.tracks.filter((x) => x !== t));
  getTracks = () => this.tracks;
}

/** A card whose every answer the test controls. */
export interface Fake extends CardSource {
  devices: Devices;
  video: () => Promise<Track>;
  audio: () => Promise<Track>;
}

export function fakeSource() {
  const videos: Track[] = [];
  const audios: Track[] = [];
  const opened: string[] = [];
  /** Sound devices that were asked for. */
  const heard: string[] = [];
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
    openAudio: async (id: string) => {
      heard.push(id);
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
  return { source, videos, audios, opened, heard, live, change: () => changed() };
}

export const CHOICE: Choice = { video: CARD, audio: SOUND };
export const settle = () => vi.advanceTimersByTimeAsync(0);
export const refuse = (name: string) => () => Promise.reject(new DOMException('', name));
