// Copies the picture a video is showing, as the grey bytes the reader wants.
import type { Grey } from './api';

export function toGrey(rgba: Uint8ClampedArray): Uint8Array {
  const grey = new Uint8Array(rgba.length / 4);
  for (let from = 0, to = 0; to < grey.length; from += 4, to++) {
    grey[to] = (rgba[from] * 77 + rgba[from + 1] * 150 + rgba[from + 2] * 29) >> 8;
  }
  return grey;
}

/** One canvas, used again for every copy. Null while the video has no picture. */
export function pictureCopier(): (video: HTMLVideoElement) => Grey | null {
  const canvas = document.createElement('canvas');
  let context: CanvasRenderingContext2D | null = null;
  return (video) => {
    const { videoWidth: width, videoHeight: height } = video;
    if (!width || !height || video.readyState < 2) return null;
    if (!context || canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      context = canvas.getContext('2d', { willReadFrequently: true });
    }
    if (!context) throw new Error('The picture could not be copied.');
    context.drawImage(video, 0, 0);
    return { width, height, bytes: toGrey(context.getImageData(0, 0, width, height).data) };
  };
}
