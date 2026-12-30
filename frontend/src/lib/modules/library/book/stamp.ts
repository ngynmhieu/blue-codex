/** What is drawn at a stamp's place: the stamp, an empty place, "Add a game". Sizes are in cells. */
import { COVER_H, COVER_W, crest, tones, withoutGold } from '$lib/shared/dither';
import { PAPER, grey, type DrawArt } from '$lib/shared/paper';
import type { CoverSettings } from '../api';

/** A cover in grey, twice: as it lies there, and with its gold. */
export interface StampPicture {
  quiet: CanvasImageSource;
  gold: CanvasImageSource;
  /** The cover is set to Bold: its picture is coarser. */
  bold: boolean;
}

const INK = 4;
/** A lifted stamp grows by so much in height, in CSS pixels: what fits between the name above it and its own. */
const GROWS_PX = 12;
/** Of that, a third goes down; and it throws a shadow so far. */
const DOWN = 1 / 3;
const SHADOW = 2;
/** The dark mount around the stamp. */
const MOUNT = 2;

/** Room around a stamp for its mount, and for lifting it. `cell` in CSS pixels. */
export const reach = (cell: number) => Math.round(GROWS_PX / cell) + MOUNT + SHADOW;

/** A picture of 240 × 320 grey values. */
function canvasOf(at: (i: number) => number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = COVER_W;
  canvas.height = COVER_H;
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  const image = g.createImageData(COVER_W, COVER_H);
  for (let i = 0; i < COVER_W * COVER_H; i++) image.data.fill(Math.round(255 * Math.min(1, at(i))), i * 4, i * 4 + 3);
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
  g.putImageData(image, 0, 0);
  return canvas;
}

export function pictureOf(map: Uint8Array, { gold, pixel }: CoverSettings): StampPicture {
  const [plain, lit] = [tones(map, 0), tones(map, gold)];
  return { quiet: canvasOf((i) => plain[i]), gold: canvasOf((i) => lit[i]), bold: pixel === 'bold' };
}

let shield: StampPicture | undefined;
/** For a game without a cover, or whose cover cannot be read. */
export function crestPicture(): StampPicture {
  const dark = { x: 0, y: 0, on: 0 };
  const draw = (scene: typeof crest) =>
    canvasOf((i) => scene(((i % COVER_W) + 0.5) / COVER_W, (Math.floor(i / COVER_W) + 0.5) / COVER_H, 0, dark, 0.75));
  return (shield ??= { quiet: draw(withoutGold(crest)), gold: draw(crest), bold: false });
}

let small: HTMLCanvasElement | undefined;
/** Lays the picture there; a bold one is first made half as large, then its cells are doubled. */
function lay(g: CanvasRenderingContext2D, from: CanvasImageSource, bold: boolean, x: number, y: number, w: number, h: number) {
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  if (!bold) return g.drawImage(from, x, y, w, h);
  small ??= document.createElement('canvas');
  small.width = Math.ceil(w / 2);
  small.height = Math.ceil(h / 2);
  const s = small.getContext('2d');
  if (!s) return;
  s.imageSmoothingQuality = 'high';
  s.drawImage(from, 0, 0, small.width, small.height);
  g.imageSmoothingEnabled = false;
  g.drawImage(small, x, y, w, h);
}

/**
 * A stamp in the middle of its box, which reaches `reach` around it. `lift` (0..1) raises it
 * and lights its gold; with `grows` false only the gold comes. Without a picture it is
 * still blank.
 */
export const stamp =
  (picture: StampPicture | null, room: number, lift: number, grows = true): DrawArt =>
  (g, boxW, boxH) => {
    const [w0, h0] = [boxW - 2 * room, boxH - 2 * room];
    const up = grows ? lift : 0;
    const more = (room - MOUNT - SHADOW) * up;
    const h = Math.round(h0 + more);
    const w = Math.round((w0 * h) / h0);
    const x = Math.round((boxW - w) / 2);
    const y = boxH - room + Math.round(DOWN * more) - h;
    g.fillStyle = grey(INK);
    g.fillRect(x - MOUNT, y - MOUNT, w + 2 * MOUNT, h + 2 * MOUNT + Math.round(SHADOW * up));
    g.fillStyle = grey(PAPER - 3);
    g.fillRect(x, y, w, h);

    // The punched edge.
    const r = Math.max(1.3, w * 0.018);
    const [nx, ny] = [Math.round(w / (r * 3.6)), Math.round(h / (r * 3.6))];
    g.fillStyle = grey(INK);
    g.beginPath();
    const hole = (cx: number, cy: number) => {
      g.moveTo(cx + r, cy);
      g.arc(cx, cy, r, 0, 7);
    };
    for (let i = 0; i <= nx; i++) for (const cy of [y, y + h]) hole(x + (i * w) / nx, cy);
    for (let i = 0; i <= ny; i++) for (const cx of [x, x + w]) hole(cx, y + (i * h) / ny);
    g.fill();

    const edge = Math.round(Math.max(4, w * 0.055));
    const inside = [x + edge, y + edge, w - 2 * edge, h - 2 * edge] as const;
    g.fillStyle = grey(INK);
    g.fillRect(...inside);
    if (!picture) return;
    lay(g, picture.quiet, picture.bold, ...inside);
    if (lift <= 0) return;
    g.globalAlpha = lift;
    lay(g, picture.gold, picture.bold, ...inside);
    g.globalAlpha = 1;
  };

/** A thin frame: a place without a stamp, darker where a game cannot be read. */
export const frame =
  (room: number, dark = false): DrawArt =>
  (g, w, h) => {
    g.strokeStyle = grey(dark ? 20 : 78);
    g.lineWidth = 1;
    g.strokeRect(room + 1.5, room + 1.5, w - 2 * room - 3, h - 2 * room - 3);
  };

/** "Add a game": a frame with a plus, faint while a game is being added, larger while pointed at. */
export const plus =
  (room: number, lift: number, busy: boolean): DrawArt =>
  (g, boxW, boxH) => {
    const [w, h] = [boxW - 2 * room, boxH - 2 * room];
    const ink = grey(busy ? 78 : INK);
    g.strokeStyle = g.fillStyle = ink;
    g.lineWidth = 2;
    g.strokeRect(room + 2, room + 2, w - 4, h - 4);
    const arm = Math.round(w * 0.17 * (1 + 0.15 * lift));
    const half = Math.max(2, Math.round(w * 0.025));
    const [x, y] = [Math.round(boxW / 2), Math.round(boxH / 2)];
    g.fillRect(x - arm, y - half, 2 * arm, 2 * half);
    g.fillRect(x - half, y - arm, 2 * half, 2 * arm);
  };
