// How strong the soft shadow must be: 0 on a dark scene, 1 on a bright one.

/** `greys` are the brightnesses behind the words, 0 to 255. */
export function strength(greys: ArrayLike<number>): number {
  if (!greys.length) return 1;
  const sorted = Array.from(greys).sort((a, b) => a - b);
  // Not the average: a few bright spots behind the words already hurt.
  const bright = sorted[Math.floor(sorted.length * 0.85)] / 255;
  return Math.min(1, Math.max(0, (bright - 0.12) / 0.5));
}

const [WIDTH, HEIGHT] = [60, 8];

/** Measures a part of what a video shows, in the video's own pixels. */
export function brightnessBehind(): (video: HTMLVideoElement, x: number, y: number, w: number, h: number) => number {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  let context: CanvasRenderingContext2D | null = null;
  return (video, x, y, w, h) => {
    context ??= canvas.getContext('2d', { willReadFrequently: true });
    if (!context || video.readyState < 2) return strength([]);
    context.drawImage(video, x, y, w, h, 0, 0, WIDTH, HEIGHT);
    const { data } = context.getImageData(0, 0, WIDTH, HEIGHT);
    const greys: number[] = [];
    for (let i = 0; i < data.length; i += 4) greys.push(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
    return strength(greys);
  };
}
