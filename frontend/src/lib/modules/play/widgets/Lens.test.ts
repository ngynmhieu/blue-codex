import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const translateArea = vi.hoisted(() => vi.fn());
const cancelLookup = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../api', () => ({ translateArea, cancelLookup }));

import type { Answer, Found } from '../api';
import { settle } from '../testCard';
import Lens from './Lens.svelte';

const drawImage = vi.fn();
let video: HTMLVideoElement;
let clicks: number;

beforeEach(() => {
  vi.useFakeTimers();
  const getImageDataOf = (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
  const getImageData = (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage, getImageData, createImageData: getImageDataOf, putImageData() {}, fillRect() {} } as never);
  drawImage.mockReset();
  cancelLookup.mockClear();
  translateArea.mockReset().mockResolvedValue(answer('Lửa'));
  clicks = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const found = (vi: string): Found => ({ en: vi, vi, area: { left: 40, top: 40, right: 90, bottom: 60 }, rows: 1, heading: false, capital: 20 });
const answer = (...words: string[]): Answer => ({ found: words.map(found), problem: null });

/** The picture is shown at half of the layer's size. */
function open(size = { width: 1920, height: 1080 }, height = 540) {
  video = document.createElement('video');
  Object.defineProperties(video, { videoWidth: { value: size.width }, videoHeight: { value: size.height } });
  video.addEventListener('click', () => clicks++);
  document.body.append(video);
  return render(Lens, { game: 'fft', video, box: { left: 0, top: 0, width: 960, height } });
}
const mouse = (type: string, x: number, y: number) => fireEvent(video, new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }));
async function drag(from: [number, number], to: [number, number]) {
  await mouse('pointerdown', ...from);
  await mouse('pointermove', ...to);
  await mouse('pointerup', ...to);
  await mouse('click', ...to);
  await settle();
}
const isOpen = (view: ReturnType<typeof open>) => view.container.querySelector('.layer')!.classList.contains('open');

it('leaves a click alone', async () => {
  const view = open();
  await drag([100, 100], [103, 104]);
  expect([isOpen(view), clicks, translateArea.mock.calls.length]).toEqual([false, 1, 0]);
});

it('asks for the dragged area and shows the words', async () => {
  const view = open();
  await drag([400, 200], [200, 100]);
  expect([isOpen(view), clicks]).toEqual([true, 0]);
  expect(drawImage).toHaveBeenCalledWith(video, 0, 0);
  const [game, grey, area] = translateArea.mock.calls[0];
  expect([game, grey.width, grey.height]).toEqual(['fft', 480, 280]);
  expect(area).toEqual({ left: 40, top: 40, right: 440, bottom: 240 });
  expect(screen.getByText('Lửa')).toHaveAttribute('lang', 'vi');
});

it('shows the words as large as the English, and in its colour', async () => {
  const picture = (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(Array.from({ length: w * h }, (_, i) => (i % 5 ? [20, 20, 20, 255] : [240, 200, 90, 255])).flat()) });
  const canvas = { drawImage, getImageData: picture, createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {}, fillRect() {} };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(canvas as never);
  open();
  await drag([400, 200], [200, 100]);
  const style = screen.getByText('Lửa').style;
  expect(style.fontSize).toBe('32px');
  expect(style.color.match(/\d+/g)).toEqual(['240', '200', '90']);
});

it('works in the pixels of a smaller picture', async () => {
  open({ width: 1280, height: 720 });
  await drag([150, 150], [300, 300]);
  const [, grey, area] = translateArea.mock.calls[0];
  expect([grey.width, grey.height]).toEqual([280, 280]);
  expect(area).toEqual({ left: 40, top: 40, right: 240, bottom: 240 });
});

it('keeps the area inside the picture, and forgets a tiny one', async () => {
  const view = open();
  await drag([900, 500], [2000, 2000]);
  expect(translateArea.mock.calls[0][2]).toEqual({ left: 40, top: 40, right: 160, bottom: 120 });
  await drag([100, 100], [110, 105]);
  expect([isOpen(view), translateArea.mock.calls.length]).toEqual([false, 1]);
});

it('reaches the lowest part of a 4:3 picture', async () => {
  open({ width: 640, height: 480 }, 720);
  await drag([300, 600], [600, 720]);
  const [, grey, area] = translateArea.mock.calls[0];
  expect([grey.width, grey.height]).toEqual([280, 120]);
  expect(area).toEqual({ left: 40, top: 40, right: 240, bottom: 120 });
});

it('forgets a press that is let go elsewhere, and takes the pointer so it hears of it', async () => {
  const view = open();
  const capture = (video.setPointerCapture = vi.fn());
  await mouse('pointerdown', 100, 100);
  expect(capture).toHaveBeenCalledOnce();
  await mouse('lostpointercapture', 100, 100);
  await mouse('pointermove', 400, 300);
  expect(isOpen(view)).toBe(false);
});

it('keeps the click of a drag that Esc ended', async () => {
  const view = open();
  await mouse('pointerdown', 100, 100);
  await mouse('pointermove', 300, 200);
  await fireEvent.keyDown(window, { key: 'Escape' });
  await mouse('pointermove', 320, 220);
  await mouse('pointerup', 320, 220);
  await mouse('click', 320, 220);
  expect([isOpen(view), clicks]).toEqual([false, 0]);
  await drag([100, 100], [100, 100]);
  expect(clicks).toBe(1);
});

it('says when there is nothing, and what went wrong under what was found', async () => {
  translateArea.mockResolvedValueOnce(answer());
  open();
  await drag([100, 100], [300, 200]);
  expect(screen.getByText('Nothing to translate here')).toHaveAttribute('lang', 'en');
  translateArea.mockResolvedValueOnce({ ...answer('Lửa', 'Băng'), problem: 'It is not running.' });
  await drag([100, 100], [300, 200]);
  expect(screen.getByRole('status').textContent).toMatch(/Lửa\s*Băng\s*It is not running\./);
  translateArea.mockRejectedValueOnce('No English.');
  await drag([100, 100], [300, 200]);
  expect(screen.getByRole('status')).toHaveTextContent(/^No English\.$/);
});

it('says that it takes a while', async () => {
  let done = (_: Answer) => {};
  translateArea.mockReturnValueOnce(new Promise((d) => (done = d)));
  open();
  await drag([100, 100], [300, 200]);
  expect(screen.getByRole('status')).toHaveTextContent(/^$/);
  await vi.advanceTimersByTimeAsync(2100);
  expect(screen.getByRole('status')).toHaveTextContent('Translating…');
  done(answer('Lửa'));
  await settle();
  expect(screen.getByRole('status')).toHaveTextContent(/^Lửa$/);
});

it('takes another area from the held picture, and drops the older answer', async () => {
  let late = (_: Answer) => {};
  translateArea.mockReturnValueOnce(new Promise((d) => (late = d))).mockResolvedValueOnce(answer('Băng'));
  open();
  await drag([100, 100], [300, 200]);
  await drag([400, 100], [600, 200]);
  late(answer('Lửa'));
  await settle();
  expect(screen.queryByText('Lửa')).toBeNull();
  expect(screen.getByText('Băng')).toBeInTheDocument();
  expect([drawImage.mock.calls.length, cancelLookup.mock.calls.length]).toEqual([1, 1]);
});

it('ends on a press that does not move, which does not reach the game', async () => {
  const view = open();
  await drag([100, 100], [300, 200]);
  await mouse('pointerdown', 500, 400);
  expect(isOpen(view)).toBe(true);
  await mouse('pointerup', 500, 400);
  await mouse('click', 500, 400);
  expect([isOpen(view), clicks]).toEqual([false, 0]);
  await drag([500, 400], [500, 400]);
  expect(clicks).toBe(1);
});

it('ends on Esc, a lost pointer, another picture and a hidden window, and cancels', async () => {
  translateArea.mockReturnValue(new Promise(() => {}));
  const view = open();
  const ends = [
    () => fireEvent.keyDown(window, { key: 'Escape' }),
    () => fireEvent(video, new Event('emptied')),
    () => fireEvent(video, new Event('resize')),
    () => fireEvent(document, new Event('visibilitychange')),
    () => fireEvent(document, new Event('fullscreenchange')),
  ];
  for (const [n, end] of ends.entries()) {
    await drag([100, 100], [300, 200]);
    expect(isOpen(view)).toBe(true);
    await end();
    expect([isOpen(view), cancelLookup.mock.calls.length]).toEqual([false, n + 1]);
  }
  await mouse('pointerdown', 100, 100);
  await mouse('pointermove', 300, 200);
  await mouse('pointercancel', 300, 200);
  expect(isOpen(view)).toBe(false);
  await drag([100, 100], [300, 200]);
  view.unmount();
  expect(cancelLookup).toHaveBeenCalledTimes(ends.length + 1);
});
