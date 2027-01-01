import { afterEach, describe, expect, it, vi } from 'vitest';
import { cutOut, pictureCopier, toGrey } from './picture';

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

describe('cutOut', () => {
  afterEach(() => vi.restoreAllMocks());

  it('takes a little around the area, but not beyond the picture', () => {
    const getImageData = vi.fn((_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ getImageData } as never);
    const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 });
    const middle = cutOut(canvas, { left: 100.5, top: 200, right: 300, bottom: 240 });
    expect(getImageData).toHaveBeenLastCalledWith(60, 160, 280, 120);
    expect(middle).toMatchObject({ left: 60, top: 160, grey: { width: 280, height: 120 }, area: { left: 40.5, top: 40, right: 240, bottom: 80 } });
    cutOut(canvas, { left: 10, top: 5, right: 1270, bottom: 720 });
    expect(getImageData).toHaveBeenLastCalledWith(0, 0, 1280, 720);
  });
});
