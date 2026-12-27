import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Grey, Reading } from './api';
import { startReading } from './readLoop';

const picture: Grey = { width: 1, height: 1, bytes: new Uint8Array(1) };
const reading: Reading = { view: { subtitles: [], marks: [], wrong_script: false }, heard: [], ocr_ms: 5, restarts: 0, problem: null };
const after = (ms: number) => new Promise<Reading>((done) => setTimeout(() => done(reading), ms));

function start(read: (p: Grey) => Promise<Reading>, grab: () => Grey | null = () => picture) {
  const spies = { grab: vi.fn(grab), read: vi.fn(read), onReading: vi.fn(), onError: vi.fn() };
  return { ...spies, stop: startReading(spies) };
}

describe('startReading', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('sends the next picture only after the answer, and copies it only then', async () => {
    const loop = start(() => after(600));
    await vi.advanceTimersByTimeAsync(599);
    expect([loop.grab.mock.calls.length, loop.read.mock.calls.length]).toEqual([1, 1]);
    await vi.advanceTimersByTimeAsync(2);
    expect([loop.grab.mock.calls.length, loop.read.mock.calls.length]).toEqual([2, 2]);
    loop.stop();
  });

  it('keeps 250 ms between reads when reading is fast', async () => {
    const loop = start(() => after(30));
    await vi.advanceTimersByTimeAsync(249);
    expect(loop.read).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(752);
    expect(loop.read).toHaveBeenCalledTimes(5);
    loop.stop();
  });

  it('waits for the first picture', async () => {
    let shown: Grey | null = null;
    const loop = start(() => after(1), () => shown);
    await vi.advanceTimersByTimeAsync(600);
    expect(loop.read).not.toHaveBeenCalled();
    shown = picture;
    await vi.advanceTimersByTimeAsync(250);
    expect(loop.read).toHaveBeenCalled();
    loop.stop();
  });

  it('lets nothing arrive after stop, not even an answer on its way', async () => {
    const loop = start(() => after(100));
    await vi.advanceTimersByTimeAsync(50);
    loop.stop();
    await vi.advanceTimersByTimeAsync(2000);
    expect(loop.onReading).not.toHaveBeenCalled();
    expect(loop.read).toHaveBeenCalledTimes(1);

    const failing = start(() => new Promise((_, no) => setTimeout(() => no('late'), 100)));
    await vi.advanceTimersByTimeAsync(50);
    failing.stop();
    await vi.advanceTimersByTimeAsync(2000);
    expect(failing.onError).not.toHaveBeenCalled();
  });

  it('stops when it is told to while an answer or an error is handled', async () => {
    for (const read of [() => after(1), () => Promise.reject('no')]) {
      const spies = { grab: vi.fn(() => picture), read: vi.fn(read), onReading: vi.fn(() => stop()), onError: vi.fn(() => stop()) };
      const stop = startReading(spies);
      await vi.advanceTimersByTimeAsync(2000);
      expect(spies.grab).toHaveBeenCalledTimes(1);
    }
  });

  it('stops while there is no picture yet', async () => {
    const loop = start(() => after(1), () => null);
    await vi.advanceTimersByTimeAsync(300);
    loop.stop();
    const before = loop.grab.mock.calls.length;
    await vi.advanceTimersByTimeAsync(2000);
    expect(loop.grab).toHaveBeenCalledTimes(before);
  });

  it('reports an error and goes on reading', async () => {
    let n = 0;
    const loop = start(() => (n++ === 0 ? Promise.reject('Play is not open.') : after(1)));
    await vi.advanceTimersByTimeAsync(300);
    expect(loop.onError).toHaveBeenCalledWith('Play is not open.');
    expect(loop.onReading).toHaveBeenCalledTimes(1);
    loop.stop();
  });

  it('reports a picture that cannot be copied and goes on', async () => {
    const loop = start(() => after(1), () => { throw new Error('no canvas'); });
    await vi.advanceTimersByTimeAsync(300);
    expect(loop.onError).toHaveBeenCalledTimes(2);
    loop.stop();
  });

  it('tells how long the copy and the answer took', async () => {
    const loop = start(() => after(40));
    await vi.advanceTimersByTimeAsync(50);
    const timing = loop.onReading.mock.calls[0][1];
    expect(timing.reply_ms).toBeCloseTo(40, 0);
    expect(timing.copy_ms).toBeCloseTo(0, 0);
    loop.stop();
  });
});
