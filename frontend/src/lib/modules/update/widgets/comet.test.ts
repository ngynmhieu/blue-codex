import { describe, expect, it } from 'vitest';
import { nightStage } from '$lib/shared/dither';
import { cometScene, numberWidth, rest, type Look } from './comet';
import { FIGURES } from './figures';

const stage = nightStage(1280, 720, 1);
const { w, h, head } = stage;
const off = { x: 0.5, y: 0.5, on: 0 };
const look = (more: Partial<Look> = {}): Look => ({ state: 'offered', text: '0.4.0', gold: 0, pointed: false, since: 0, ...more });
/** Fully there, as after a second on screen. */
const there = () => ({ ...rest(), vis: 1 });

/** Every cell of a frame, asked for the way DitherCanvas does. */
function frame(l: Look, now = there(), t = 5): Float64Array {
  const scene = cometScene(stage, l, now);
  const cells = new Float64Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) cells[y * w + x] = scene((x + 0.5) / w, (y + 0.5) / h, t, off, w / h);
  return cells;
}

describe('numberWidth', () => {
  it('counts the figures and the cell between them', () => {
    expect(numberWidth('0.4.0')).toBe(29);
    expect(numberWidth('0.10.12')).toBe(41);
  });

  it('leaves out what has no shape', () => {
    expect(numberWidth('0.4.0-b')).toBe(29);
    expect(numberWidth('')).toBe(0);
  });

  it('has figures of eleven even rows', () => {
    for (const rows of Object.values(FIGURES)) {
      expect(rows).toHaveLength(11);
      expect(new Set(rows.map((r) => r.length)).size).toBe(1);
    }
  });
});

describe('cometScene', () => {
  it.each(['0.4.0', '0.10.12', '100%'])('writes %s in night on gold', (text) => {
    const cells = frame(look({ text }));
    let night = 0;
    cells.forEach((L, i) => {
      if (L !== 0) return;
      night++;
      for (const n of [i - 1, i + 1, i - w, i + w]) expect([0, 1.2]).toContain(cells[n]);
    });
    const dots = [...text].flatMap((c) => FIGURES[c].join('').split('')).filter((d) => d === '#').length;
    expect(night).toBe(dots);
  });

  it('is transparent away from the comet', () => {
    const cells = frame(look());
    expect(cells[0]).toBe(-1);
    expect(cells[w * h - 1]).toBe(-1);
    expect(cells[head.y * w + head.x]).toBe(1.2);
  });

  it('leaves only a small gold star after Later', () => {
    const cells = frame(look({ state: 'later' }), { ...rest(), star: 1 });
    const lit = [...cells.keys()].filter((i) => cells[i] >= 0);
    expect(lit.length).toBeGreaterThan(0);
    for (const i of lit) {
      expect(cells[i]).toBe(1.2);
      expect(Math.hypot((i % w) - head.x, Math.floor(i / w) - head.y)).toBeLessThanOrEqual(6);
    }
  });

  it('has flown off the page after 1.7 s', () => {
    const flying = look({ state: 'flying', text: '100%', gold: 1, since: 10 });
    expect(frame(flying, there(), 10).some((L) => L >= 0)).toBe(true);
    expect(frame(flying, there(), 11.7).every((L) => L === -1)).toBe(true);
  });

  it('runs gold along the tail as the download goes on', () => {
    const bright = (gold: number) => frame(look({ gold }), { ...there(), p: gold }).reduce((sum, L) => sum + Math.max(0, L), 0);
    expect(bright(0.5)).toBeGreaterThan(bright(0));
    expect(bright(1)).toBeGreaterThan(bright(0.5));
  });
});
