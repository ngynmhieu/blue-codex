// The fake game as a capture card: the same CardSource as the real one, with
// faults on purpose, and a webcam next to it that must never be opened.
import type { CardSource, Device } from '../card';

export type CardFault = 'unplug' | 'in_use' | 'not_allowed' | 'freeze' | 'black' | 'small' | 'sound';

export interface FakeCard extends CardSource {
  /** Breaks the card, or repairs it with null. */
  fail(fault: CardFault | null): void;
  /** True when the webcam was opened, which must never happen. */
  webcam(): boolean;
  /** Stops drawing. */
  end(): void;
}

const SMALL = { width: 1280, height: 720 };

export function fakeCard(game: HTMLCanvasElement): FakeCard {
  // The card sends a copy of the game, so it can freeze while the game goes on.
  const out = document.createElement('canvas');
  const context = out.getContext('2d');
  const tracks = { video: new Set<MediaStreamTrack>(), audio: new Set<MediaStreamTrack>() };
  let fault: CardFault | null = null;
  let changed = () => {};
  let webcam = false;
  let plugged = 1;
  let next = 0;

  const device = (id: string, label: string): Device => ({ id, label, group: id });
  const refuse = (name: string) => {
    throw new DOMException('A made-up fault.', name);
  };

  /** At once, so a card that is opened now already has the right size. */
  function resize() {
    const { width, height } = fault === 'small' ? SMALL : game;
    if (out.width === width && out.height === height) return;
    out.width = width;
    out.height = height;
  }
  resize();

  function draw() {
    next = requestAnimationFrame(draw);
    if (!context || fault === 'freeze') return;
    if (fault === 'black') context.fillRect(0, 0, out.width, out.height);
    else context.drawImage(game, 0, 0, out.width, out.height);
  }
  draw();

  /** What the browser does when a device goes away. */
  function lose(kind: 'video' | 'audio') {
    for (const track of tracks[kind]) {
      const live = track.readyState === 'live';
      track.stop();
      if (live) track.dispatchEvent(new Event('ended'));
    }
    tracks[kind].clear();
  }

  return {
    fail(wanted) {
      fault = wanted;
      resize();
      if (fault === 'unplug') plugged++;
      if (fault === 'unplug' || fault === 'in_use' || fault === 'not_allowed') {
        lose('video');
        lose('audio');
      }
      if (fault === 'sound') lose('audio');
      changed();
    },
    webcam: () => webcam,
    end: () => cancelAnimationFrame(next),

    unlock: async () => {},
    list: async () => {
      const there = fault !== 'unplug';
      return {
        video: [device('webcam', 'UGREEN Camera 4K'), ...(there ? [device(`card${plugged}`, 'UGREEN 25854')] : [])],
        audio: [device('webcam-mic', 'Microphone (UGREEN Camera Audio)'), ...(there ? [device(`sound${plugged}`, 'Digital Audio Interface (UGREEN 25854)')] : [])],
      };
    },
    async openVideo(id) {
      if (id === 'webcam') {
        webcam = true;
        refuse('NotAllowedError');
      }
      if (fault === 'in_use') refuse('NotReadableError');
      if (fault === 'not_allowed') refuse('NotAllowedError');
      if (fault === 'unplug') refuse('NotFoundError');
      const [track] = out.captureStream(60).getVideoTracks();
      track.getSettings = () => ({ width: out.width, height: out.height });
      tracks.video.add(track);
      return track;
    },
    async openAudio() {
      if (fault && ['sound', 'unplug', 'in_use', 'not_allowed'].includes(fault)) refuse('NotReadableError');
      // Silence, but a real track that can end.
      const [track] = new AudioContext().createMediaStreamDestination().stream.getAudioTracks();
      tracks.audio.add(track);
      return track;
    },
    onChange(run) {
      changed = run;
      return () => (changed = () => {});
    },
  };
}
