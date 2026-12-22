import { afterEach, describe, expect, it, vi } from 'vitest';
import { pictureCopier, toGrey } from './picture';

describe('toGrey', () => {
  it('weighs the colours the way the eye does', () => {
    const rgba = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 0, 255, 0, 255]);
    expect([...toGrey(rgba)]).toEqual([255, 0, 149]);
  });
});

describe('pictureCopier', () => {
  afterEach(() => vi.restoreAllMocks());

  it('gives nothing before the video has a picture, then the whole picture', () => {
    const drawImage = vi.fn();
    const getImageData = (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage, getImageData } as never);
    const video = { videoWidth: 0, videoHeight: 0, readyState: 0 };
    const copy = pictureCopier();
    expect(copy(video as HTMLVideoElement)).toBeNull();
    Object.assign(video, { videoWidth: 4, videoHeight: 2, readyState: 4 });
    const picture = copy(video as HTMLVideoElement)!;
    expect([picture.width, picture.height, picture.bytes.length]).toEqual([4, 2, 8]);
    expect(drawImage).toHaveBeenCalledWith(video, 0, 0);
  });
});
