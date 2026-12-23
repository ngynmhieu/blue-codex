import { describe, expect, it } from 'vitest';
import type { Grey } from './api';
import { pictureWatch } from './watch';

const picture = (level: (n: number) => number): Grey => ({
  width: 100, height: 100, bytes: Uint8Array.from({ length: 10_000 }, (_, n) => level(n)),
});
const BLACK = picture((n) => n % 4);
const BLUE = picture(() => 60);
const GAME = picture((n) => n % 200);

/** Checks four times a second from `from` to `to`; returns the last answer. */
function run(watch: ReturnType<typeof pictureWatch>, from: number, to: number, o: { frames?: boolean; look?: Grey; visible?: boolean } = {}) {
  let answer = 'ok';
  for (let t = from; t <= to; t += 250) {
    if (o.frames ?? true) watch.frame(t);
    if (o.look) watch.look(o.look, t);
    answer = watch.check(t, o.visible ?? true);
  }
  return answer;
}

describe('pictureWatch', () => {
  it('is frozen after 2 s without a new frame', () => {
    const watch = pictureWatch();
    expect(run(watch, 0, 5000)).toBe('ok');
    expect(run(watch, 5250, 6750, { frames: false })).toBe('ok');
    expect(run(watch, 7000, 7000, { frames: false })).toBe('frozen');
    expect(run(watch, 7250, 7250)).toBe('ok');
  });

  it('is frozen when the first frame never comes', () => {
    expect(run(pictureWatch(), 0, 2000, { frames: false })).toBe('frozen');
  });

  it('expects no frames while hidden, and gives 2 s after that', () => {
    const watch = pictureWatch();
    run(watch, 0, 1000);
    expect(run(watch, 1250, 300_000, { frames: false, visible: false })).toBe('ok');
    expect(run(watch, 300_250, 302_000, { frames: false })).toBe('ok');
    expect(run(watch, 302_250, 302_250, { frames: false })).toBe('frozen');
  });

  it('has no picture after 3 s of black or one colour', () => {
    for (const flat of [BLACK, BLUE]) {
      const watch = pictureWatch();
      expect(run(watch, 0, 2750, { look: flat })).toBe('ok');
      expect(run(watch, 3000, 3000, { look: flat })).toBe('no_picture');
      expect(run(watch, 3250, 3250, { look: GAME })).toBe('ok');
    }
  });

  it('notices that the PC slept', () => {
    const watch = pictureWatch();
    run(watch, 0, 1000);
    expect(watch.check(13_000, true)).toBe('slept');
    expect(run(watch, 13_250, 14_000)).toBe('ok');
  });

  it('does not take a hidden window for sleep', () => {
    const watch = pictureWatch();
    watch.check(0, true);
    watch.check(250, false);
    expect(watch.check(60_250, false)).toBe('ok');
    expect(watch.check(120_250, true)).toBe('ok');
  });
});
