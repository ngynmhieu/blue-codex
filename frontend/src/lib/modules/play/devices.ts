// The real capture card, over the browser's device API.
import { FULL, type CardSource, type Device } from './card';

const NO_PROCESSING = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

export function realDevices(): CardSource {
  const media = navigator.mediaDevices;

  async function infos() {
    // "default" and "communications" are second names for a device in the list.
    return (await media.enumerateDevices()).filter((d) => d.deviceId !== 'default' && d.deviceId !== 'communications');
  }

  return {
    async unlock() {
      const all = await media.enumerateDevices();
      for (const [kind, wish] of [['videoinput', { video: true }], ['audioinput', { audio: true }]] as const) {
        const hidden = all.filter((d) => d.kind === kind);
        if (!hidden.length || hidden.some((d) => d.label)) continue;
        try {
          (await media.getUserMedia(wish)).getTracks().forEach((track) => track.stop());
        } catch (e) {
          // A busy or missing device does not matter here: the names may show anyway.
          if (kind === 'videoinput' && (e as DOMException).name === 'NotAllowedError') throw e;
        }
      }
    },

    async list() {
      const all = await infos();
      const of = (kind: MediaDeviceKind): Device[] =>
        all.filter((d) => d.kind === kind).map((d) => ({ id: d.deviceId, label: d.label, group: d.groupId }));
      return { video: of('videoinput'), audio: of('audioinput') };
    },

    async openVideo(id) {
      const size = { width: { ideal: FULL.width }, height: { ideal: FULL.height } };
      const stream = await media.getUserMedia({ video: { deviceId: { exact: id }, ...size, frameRate: { ideal: 60 } } });
      return stream.getVideoTracks()[0];
    },

    async openAudio(id) {
      const stream = await media.getUserMedia({ audio: { deviceId: { exact: id }, ...NO_PROCESSING, channelCount: 2 } });
      return stream.getAudioTracks()[0];
    },

    onChange(run) {
      media.addEventListener('devicechange', run);
      return () => media.removeEventListener('devicechange', run);
    },
  };
}
