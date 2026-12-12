import { describe, expect, it } from 'vitest';
import { NO_TEXT, type PageText } from '../pageText';
import { codexPage } from './codexPage';

const off = { x: 0.5, y: 0.5, on: 0 };
const A = 720 / 245;

describe('codexPage', () => {
  it('with NO_TEXT has no gold', () => {
    const scene = codexPage(NO_TEXT);
    const failures: { x: number; y: number; on: number; L: number }[] = [];
    for (const on of [0, 1])
      for (let y = 0; y < 1; y += 0.005)
        for (let x = 0; x < 1; x += 0.005) {
          const L = scene(x, y, 2, { x: 0.6, y: 0.7, on }, A);
          if (L >= 0.5) failures.push({ x, y, on, L });
        }
    expect(failures).toEqual([]);
  });

  it('paints gold where the gold mask is, complete at rest', () => {
    const text: PageText = {
      ink: () => 0,
      gold: (u, r) => (u >= 0.2 && u <= 0.6 && r >= 0.2 && r <= 0.25 ? 1 : 0),
    };
    const scene = codexPage(text);
    const gold: { x: number; y: number }[] = [];
    for (let y = 0; y < 1; y += 0.005)
      for (let x = 0; x < 1; x += 0.005) if (scene(x, y, 0, off, A) > 1) gold.push({ x, y });
    expect(gold.length).toBeGreaterThan(0);
    // With the light on, the write starts again at t = 0, so none of it is written yet.
    const lit = { x: 0.5, y: 0.5, on: 1 };
    expect(gold.filter((p) => scene(p.x, p.y, 0, lit, A) >= 0.5)).toEqual([]);
  });

  it('fades at the bottom', () => {
    expect(codexPage(NO_TEXT)(0.3, 0.999, 0, off, A)).toBeLessThan(0.1);
  });

  it('leaves the sky above the book dark between the stars', () => {
    let lit = 0;
    let n = 0;
    for (let y = 0; y < 0.4; y += 0.01)
      for (let x = 0; x < 1; x += 0.01) {
        n++;
        if (codexPage(NO_TEXT)(x, y, 1, off, A) > 0.004) lit++;
      }
    expect(lit / n).toBeLessThan(0.15);
  });
});
