// Paints the fake game: the layout and brightness of the real one, none of its
// art. Places and shades come from the saved still pictures.
import type { FakeBubble, Frame } from './scenario';

export const WIDTH = 1920;
export const HEIGHT = 1080;

const BOX = {
  low: { x: 250, y: 748, w: 1480, h: 205, textX: 288, nameX: 265 },
  // A portrait stands left of the text.
  high: { x: 475, y: 165, w: 1000, h: 205, textX: 681, nameX: 490 },
};
const TEXT = '46px Literata, Georgia, serif';
const NAME = '600 34px Literata, Georgia, serif';
/** Narration: the middle of its first row, and from row to row. */
const SCENE = { x: WIDTH / 2, y: 500, row: 83 };
const TELL = '54px Literata, Georgia, serif';
const HINT = '26px Literata, Georgia, serif';

/** Slight noise, so the paper is not perfectly flat. */
function grain(): HTMLCanvasElement {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 128;
  const ctx = tile.getContext('2d')!;
  let seed = 7;
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      seed = (seed * 16807) % 2147483647;
      ctx.fillStyle = `rgb(${seed % 2 ? '255 255 255' : '0 0 0'} / ${(seed % 7) / 100})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  return tile;
}

export function painter(ctx: CanvasRenderingContext2D): (frame: Frame, t: number) => void {
  const noise = ctx.createPattern(grain(), 'repeat')!;

  /** Light letters with a dark edge, straight on the moving scene. */
  function paintNarration(b: FakeBubble) {
    ctx.save();
    ctx.font = TELL;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgb(20 16 14)';
    ctx.fillStyle = 'rgb(240 235 222)';
    b.text.split('\n').forEach((row, n) => {
      ctx.strokeText(row, SCENE.x, SCENE.y + n * SCENE.row);
      ctx.fillText(row, SCENE.x, SCENE.y + n * SCENE.row);
    });
    ctx.restore();
  }

  function paintBubble(b: FakeBubble) {
    if (b.place === 'scene') return paintNarration(b);
    const box = BOX[b.place];
    ctx.save();
    ctx.globalAlpha = b.alpha;
    ctx.translate(b.dx, b.dy);
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.w, box.h, 24);
    ctx.fillStyle = 'rgb(190 175 145)';
    ctx.fill();
    ctx.fillStyle = noise;
    ctx.fill();
    if (b.place === 'high') {
      ctx.fillStyle = 'rgb(140 90 60)';
      ctx.fillRect(box.x + 4, box.y + 14, 172, box.h - 28);
    }
    ctx.font = NAME;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgb(50 40 35)';
    ctx.strokeText(b.speaker, box.nameX, box.y + 6);
    ctx.fillStyle = 'rgb(235 228 210)';
    ctx.fillText(b.speaker, box.nameX, box.y + 6);
    ctx.font = TEXT;
    ctx.fillStyle = 'rgb(60 48 38)';
    b.text.split('\n').forEach((row, n) => ctx.fillText(row, box.textX, box.y + 64 + n * 54));
    ctx.restore();
  }

  return (frame, t) => {
    ctx.fillStyle = 'rgb(28 26 34)';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    for (let n = 0; n < 12; n++) {
      const x = ((n * 211 + t / 12) % (WIDTH + 300)) - 300;
      ctx.fillStyle = `rgb(${50 + n * 6} ${44 + n * 4} ${40 + n * 3})`;
      ctx.fillRect(x, 90 + ((n * 173) % 640), 260, 120);
    }
    ctx.font = HINT;
    ctx.fillStyle = 'rgb(200 195 180)';
    ctx.fillText('Pause', 84, 1058);
    ctx.fillText('Auto-proceed Off', 1370, 1058);
    ctx.fillText('Next', 1838, 1058);
    if (frame.menu) {
      ctx.font = TEXT;
      ctx.fillText('No.', 1500, 300);
      ctx.fillText('Yes', 1500, 360);
      ctx.fillText('Move  Act  Wait  Status', 300, 640);
      ctx.fillText(String(128 + (Math.floor(t / 700) % 9)), 900, 420 - ((t / 20) % 40));
    }
    frame.bubbles.forEach(paintBubble);
    if (frame.flash) {
      ctx.fillStyle = 'rgb(255 255 255 / 0.96)';
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
  };
}
