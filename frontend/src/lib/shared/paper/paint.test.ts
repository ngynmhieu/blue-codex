import { afterEach, describe, expect, it, vi } from 'vitest';
import { PAPER, cellsOf, createPainter, readLines, type Line } from './paint';

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;

/** Lays out text by hand: every letter is 10 px wide, a line holds `room` of them and is 30 px high. */
function layOut(room: number) {
  Range.prototype.getClientRects = function (this: Range) {
    const i = this.startOffset;
    const line = Math.floor(i / room);
    const ends = i % room === room - 1; // The space where a line breaks takes no room.
    return [rect(100 + (i % room) * 10, 50 + line * 30, ends ? 0 : 10, 30)] as unknown as DOMRectList;
  };
}

/** A canvas that knows only filled boxes and where words were written. */
function fakeCanvas() {
  const written: { text: string; x: number; y: number }[] = [];
  const laid: number[][] = [];
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    const px = new Map<string, number>();
    let at = [0, 0];
    let clip = [0, 0, 1e9, 1e9];
    const saved: number[][][] = [];
    const g = {
      fillStyle: '',
      font: '',
      save: () => saved.push([at, clip]),
      restore: () => ([at, clip] = saved.pop()!),
      translate: (x: number, y: number) => (at = [at[0] + x, at[1] + y]),
      scale() {},
      beginPath() {},
      rect: (x: number, y: number, w: number, h: number) => (clip = [x, y, x + w, y + h]),
      clip() {},
      fillRect(x: number, y: number, w: number, h: number) {
        const v = Number(/\d+/.exec(g.fillStyle)![0]);
        for (let j = y + at[1]; j < y + at[1] + h; j++)
          for (let i = x + at[0]; i < x + at[0] + w; i++)
            if (i >= clip[0] && j >= clip[1] && i < clip[2] && j < clip[3]) px.set(`${i},${j}`, v);
      },
      measureText: (text: string) => ({ width: text.length * 10, fontBoundingBoxAscent: 20 }),
      fillText: (text: string, x: number, y: number) => written.push({ text, x, y }),
      drawImage(sheet: HTMLCanvasElement, ...box: number[]) {
        laid.push(box);
        g.fillStyle = 'rgb(4 4 4)';
        g.fillRect(...(box.map(Math.round) as [number, number, number, number]));
      },
      getImageData(x: number, y: number, w: number, h: number) {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[(j * w + i) * 4] = px.get(`${x + i},${y + j}`) ?? 0;
        return { data };
      },
    };
    return g;
  } as never;
  return { written, laid };
}

const line = (over: Partial<Line> = {}): Line => ({ text: 'Ừ', x: 20, top: 10, height: 30, ascent: 20.5, font: '700 22px x', tone: 0.016, ...over });

afterEach(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  delete (Range.prototype as { getClientRects?: unknown }).getClientRects;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('readLines', () => {
  it('finds each line where the browser put it, from the corner of the page', () => {
    layOut(7);
    document.body.innerHTML = '<div><p>Hello, từ đây</p></div>';
    const page = document.querySelector('div')!;
    page.getBoundingClientRect = () => rect(90, 40, 500, 500);
    const lines = readLines(page);
    expect(lines.map(({ x, top }) => [x, top])).toEqual([[10, 10], [10, 40]]);
    expect(lines.map((l) => l.text)).toEqual(['Hello,', 'từ đây']);
  });

  it('leaves out what is not to be painted', () => {
    layOut(99);
    document.body.innerHTML = '<div><p data-unpainted>only heard</p><p>seen</p></div>';
    expect(readLines(document.querySelector('div')!).map((l) => l.text)).toEqual(['seen']);
  });
});

it('gives the place of art in whole cells', () => {
  document.body.innerHTML = '<div><i></i></div>';
  const page = document.querySelector('div')!;
  const art = document.querySelector('i')!;
  page.getBoundingClientRect = () => rect(10, 20, 500, 500);
  art.getBoundingClientRect = () => rect(50, 60, 75, 101);
  expect(cellsOf(page, art, 2)).toEqual({ x: 20, y: 20, w: 38, h: 51 });
});

describe('the painter', () => {
  it('keeps the paper with its art and the same with the words apart', () => {
    fakeCanvas();
    const painter = createPainter(100, 40, 1)!;
    painter.paint([line()], [{ box: { x: 60, y: 5, w: 10, h: 10 }, draw: (g, w, h) => ((g.fillStyle = 'rgb(9 9 9)'), g.fillRect(0, 0, w, h)) }]);
    const at = (x: number, y: number) => [...painter.picture.data.slice((y * 100 + x) * 2, (y * 100 + x) * 2 + 2)];
    expect(at(1, 1)).toEqual([PAPER, PAPER]);
    expect(at(62, 7)).toEqual([9, 9]);
    expect(at(22, 20)).toEqual([PAPER, 4]);
  });

  it('puts the line that the letters stand on at its exact place, between two cells too', () => {
    const { written, laid } = fakeCanvas();
    createPainter(100, 40, 2)!.paint([line()], []);
    const [, top] = laid[0];
    expect(top * 2 + written[0].y).toBeCloseTo(10 + 20.5);
    expect(laid[0][0] * 2 + written[0].x).toBeCloseTo(20);
  });

  it('paints only the part it is asked for, and no more than the page has', () => {
    fakeCanvas();
    const painter = createPainter(100, 40, 1)!;
    expect(painter.paint([], [], { x: 90, y: -5, w: 20, h: 10 })).toEqual({ x: 90, y: 0, w: 10, h: 5 });
    expect(painter.picture.data[(2 * 100 + 95) * 2]).toBe(PAPER);
    expect(painter.picture.data[(2 * 100 + 50) * 2]).toBe(0);
  });
});
