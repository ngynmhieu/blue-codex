import { expect, it } from 'vitest';
import type { Area } from './api';
import { placeTexts, sizeFor, type LensText } from './lens';

const box = (left: number, top: number, right: number, bottom: number): Area => ({ left, top, right, bottom });
const text = (vi: string, area: Area, more: Partial<LensText> = {}): LensText => ({ en: vi, vi, area, rows: 1, heading: false, size: 42, colour: null, ...more });
/** Letters half as wide as high. */
const height = (vi: string, width: number, size: number) => Math.ceil((vi.length * size) / 2 / width) * size * 1.15;
const list = (left: number, ...names: string[]) => names.map((name, n) => text(name, box(left, 200 + 70 * n, left + 200, 230 + 70 * n)));

it('puts a list beside the area, each text at its own row, on the side with more room', () => {
  const left = placeTexts(list(150, 'Lửa', 'Băng'), box(120, 180, 500, 320), height);
  expect(left.over).toBe(false);
  expect(left.texts.map((t) => [t.left, t.align, t.size, t.top + (42 * 1.15) / 2])).toEqual([[544, 'left', 42, 215], [544, 'left', 42, 285]]);
  const right = placeTexts(list(1500, 'Lửa', 'Băng'), box(1450, 180, 1800, 320), height);
  expect(right.texts.map((t) => [t.left, t.width, t.align])).toEqual([[46, 1360, 'right'], [46, 1360, 'right']]);
});

it('is as large as the English, and has its colour', () => {
  expect([sizeFor(23), sizeFor(5), sizeFor(300)]).toEqual([37, 24, 90]);
  const area = box(280, 200, 1100, 300);
  const name = text('Nhẫn', box(300, 210, 500, 240), { heading: true, size: 60, colour: 'rgb(240 200 90)' });
  const words = text('Tăng tốc độ.', box(300, 250, 900, 280), { size: 30 });
  const placed = placeTexts([name, words], area, height).texts;
  expect(placed.map((t) => [t.size, t.colour])).toEqual([[60, 'rgb(240 200 90)'], [30, null]]);
  expect(placed[1].top, 'under the larger name').toBeCloseTo(328 + 69 + 12);
});

it('gives the names of a list one size when the measures differ a little', () => {
  const names = list(150, 'Lửa', 'Băng', 'Đất').map((t, n) => ({ ...t, size: [36, 40, 37][n] }));
  expect(placeTexts(names, box(120, 180, 500, 400), height).texts.map((t) => t.size)).toEqual([37, 37, 37]);
  const message = text('Không được', box(120, 180, 500, 320), { en: '', rows: 2 });
  const two = placeTexts([{ ...names[0], size: 36 }, message], box(120, 180, 500, 400), height).texts;
  expect(two.map((t) => t.size), 'a message does not count').toEqual([36, 42]);
});

it('joins two columns of a list into one line', () => {
  const two = [...list(150, 'Lửa', 'Băng'), text('Cấp', box(420, 204, 470, 226))];
  expect(placeTexts(two, box(120, 180, 500, 320), height).texts.map((t) => t.vi)).toEqual(['Lửa · Cấp', 'Băng']);
});

it('makes the letters smaller when rows are close, but not without end', () => {
  const close = (step: number) => ['Lửa', 'Băng', 'Đất'].map((name, n) => text(name, box(150, 200 + step * n, 300, 200 + step * n + step - 4)));
  const area = box(120, 180, 500, 400);
  const sizes = placeTexts(close(40), area, height).texts.map((t) => t.size);
  expect(sizes).toEqual([34, 34, 34]);
  expect(placeTexts(close(20), area, height).texts[0].top, 'under the area instead').toBe(428);
});

it('puts a description under the area, and above it where there is no room', () => {
  const name = text('Nhẫn', box(300, 210, 500, 240), { heading: true });
  const words = text('Tăng tốc độ.', box(300, 250, 900, 280));
  const under = placeTexts([name, words], box(280, 200, 1100, 300), height);
  expect(under.texts.map((t) => [t.left, t.width, t.heading])).toEqual([[280, 820, true], [280, 820, false]]);
  expect(under.texts[0].top).toBe(328);
  expect(under.texts[1].top).toBeCloseTo(328 + 48.3 + 12);
  const low = placeTexts([words], box(280, 900, 1100, 1060), height);
  expect(low.texts[0].top).toBeCloseTo(900 - 24 - 48.3);
});

it('takes the other side before smaller letters', () => {
  const long = text('x'.repeat(260), box(600, 700, 1300, 760), { rows: 3 });
  const placed = placeTexts([long], box(600, 560, 1300, 800), height).texts[0];
  expect([placed.size, placed.top < 560]).toEqual([42, true]);
});

it('keeps a narrow or a far-right area inside the picture', () => {
  const at = (vi: string, area: Area) => {
    const placed = placeTexts([text(vi, area)], area, height).texts[0];
    return [placed.left, placed.width, placed.align];
  };
  expect(at('Lửa', box(1780, 480, 1900, 540))).toEqual([1160, 700, 'right']);
  expect(at('Lửa', box(1700, 480, 1800, 540)), 'ends where the area ends').toEqual([1100, 700, 'right']);
  expect(at('x'.repeat(60), box(1700, 480, 1800, 540)), 'more rows').toEqual([1160, 700, 'left']);
  expect(at('Lửa', box(20, 480, 100, 540))).toEqual([60, 700, 'left']);
});

it('does not take sentences, or a list with a message, for a list', () => {
  const sentences = list(150, 'Đánh một kẻ địch.', 'Cũng làm bỏng.');
  expect(placeTexts(sentences, box(120, 180, 500, 320), height).texts[0].top).toBe(348);
  const message = text('Không được', box(120, 180, 500, 320), { en: '', rows: 2 });
  expect(placeTexts([...list(150, 'Lửa', 'Băng'), message], box(120, 180, 500, 320), height).texts[0].top).toBe(348);
});

it('stands over the area when the whole picture is selected', () => {
  const all = box(0, 0, 1920, 1080);
  const placed = placeTexts([text('x'.repeat(300), all, { rows: 9 })], all, height);
  expect([placed.over, placed.texts[0].left, placed.texts[0].top, placed.texts[0].size]).toEqual([true, 130, 60, 42]);
  expect(placeTexts([text('x'.repeat(99_999), all, { rows: 99 })], all, height).texts[0].size).toBe(18);
});
