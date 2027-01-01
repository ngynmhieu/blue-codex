// Copies the picture a video is showing, as the grey bytes the reader wants.
import type { Area, Grey } from './api';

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

/** Windows reads a word better with a little of the picture around it. */
const AROUND = 40;

export interface CutOut {
  grey: Grey;
  /** The area inside the cut-out. */
  area: Area;
  /** Where the cut-out was in the picture. */
  left: number;
  top: number;
}

/** A part of a held picture with a little around it, all in the picture's own pixels. */
export function cutOut(canvas: HTMLCanvasElement, area: Area): CutOut {
  const left = Math.max(0, Math.floor(area.left - AROUND));
  const top = Math.max(0, Math.floor(area.top - AROUND));
  const width = Math.min(canvas.width, Math.ceil(area.right + AROUND)) - left;
  const height = Math.min(canvas.height, Math.ceil(area.bottom + AROUND)) - top;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('The picture could not be copied.');
  const bytes = toGrey(context.getImageData(left, top, width, height).data);
  return { grey: { width, height, bytes }, area: { left: area.left - left, top: area.top - top, right: Math.min(width, area.right - left), bottom: Math.min(height, area.bottom - top) }, left, top };
}
