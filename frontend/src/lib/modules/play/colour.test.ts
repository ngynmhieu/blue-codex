import { expect, it } from 'vitest';
import { RIM, textColour } from './colour';

type Rgb = number[];
const [WIDTH, HEIGHT] = [100, 26];
/** Letters with a softer edge, or an outline, inside a rim of what is behind them. They fill most of the box. */
function colourOf(behind: Rgb, letter: Rgb, outline?: Rgb) {
  const edge = outline ?? letter.map((c, n) => (c + behind[n]) / 2);
  const row = [edge, letter, letter, letter, letter, edge, behind, behind];
  const pixel = (x: number, y: number) => (x < RIM || y < RIM || x >= WIDTH - RIM || y >= HEIGHT - RIM ? behind : row[x % row.length]);
  const all = Array.from({ length: WIDTH * HEIGHT }, (_, i) => [...pixel(i % WIDTH, Math.floor(i / WIDTH)), 255]);
  return textColour(new Uint8ClampedArray(all.flat()), WIDTH);
}

it('takes the colour of the letters', () => {
  expect(colourOf([45, 45, 45], [255, 255, 255])).toBe('rgb(255 255 255)');
  expect(colourOf([20, 20, 40], [240, 200, 90])).toBe('rgb(240 200 90)');
});

it('takes light letters, not their dark outline', () => {
  expect(colourOf([74, 125, 60], [255, 227, 77], [0, 0, 0])).toBe('rgb(255 227 77)');
});

it('makes a dark colour light enough to read, and still that colour', () => {
  const [r, g, b] = colourOf([230, 220, 200], [160, 24, 24])!.match(/\d+/g)!.map(Number);
  expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeCloseTo(140, -1);
  expect(r - g).toBeGreaterThan(120);
});

it('leaves dark greys and browns to the subtitles, and keeps a light grey', () => {
  expect(colourOf([230, 220, 200], [30, 25, 20])).toBeNull();
  expect(colourOf([30, 30, 30], [154, 154, 154])).toBe('rgb(154 154 154)');
});

it('says nothing about a box without clear letters', () => {
  expect(colourOf([90, 90, 90], [110, 110, 110])).toBeNull();
  expect(textColour(new Uint8ClampedArray(), 0)).toBeNull();
});
