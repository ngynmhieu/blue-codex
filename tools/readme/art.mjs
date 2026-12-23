// node tools/readme/art.mjs: draws the README's pictures with the app's own
// dither engine and fonts (see README.md here).
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP, MEDIA, withPage } from './chrome.mjs';

const FPS = 10;
/** The gold line writes itself, then rests. */
const LOOP_S = 7;

/** Runs in the page. Paints into canvases and hands back PNGs. */
async function studio(FRAMES, LOOP) {
  const { BAYER8, tone, readPalette, book, bookCutout } = await import('/src/lib/shared/dither/index.ts');
  const { rnd, g2, smooth } = await import('/src/lib/shared/dither/scenes/math.ts');
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  await Promise.all(['500 150px "Cormorant Garamond"', 'italic 500 40px "Cormorant Garamond"', '600 20px "Mona Sans Variable"'].map((f) => document.fonts.load(f)));

  function paint(ctx, scene, width, height, cell, ground) {
    const colours = readPalette(ground);
    const [cols, rows] = [width / cell, height / cell];
    const picture = new ImageData(cols, rows);
    for (let r = 0, k = 0; r < rows; r++)
      for (let c = 0; c < cols; c++, k += 4) {
        const L = scene((c + 0.5) / cols, (r + 0.5) / rows);
        picture.data.set([...colours[tone(L, BAYER8[r % 8][c % 8])], 255], k);
      }
    const small = Object.assign(document.createElement('canvas'), { width: cols, height: rows });
    small.getContext('2d').putImageData(picture, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, width, height);
  }
  const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
  const png = (c) => c.toDataURL('image/png').split(',')[1];

  // --- the banner: the open codex under its diamond, and the name ----------------
  const W = 1600, H = 640;
  const PLACE = { x: 690, y: -40, w: 1020, h: 680 };
  const banner = canvas(W, H);
  const ctx = banner.getContext('2d');
  const [COLS, ROWS] = [W / 4, H / 4];
  const line = { x: 0.5, y: 0.5, on: 1 };
  const still = { x: 0.5, y: 0.5, on: 0 };
  const stars = Array.from({ length: 46 }, (_, i) => ({ x: rnd(i + 3), y: rnd(i + 71) * 0.94, i }))
    // None behind the words.
    .filter((s) => s.x > 0.52 || s.y < 0.24 || s.y > 0.8);
  // What each cell needs, worked out once: only the gold line and the stars move.
  const cells = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const x = (c + 0.5) / COLS, y = (r + 0.5) / ROWS;
      const bx = (x * W - PLACE.x) / PLACE.w, by = (y * H - PLACE.y) / PLACE.h, a = PLACE.w / PLACE.h;
      const paper = bookCutout(bx, by, 0, still, a) >= 0;
      const L = book(bx, by, 0, still, a);
      const written = paper && by > 0.4 && L > 1;
      // The night itself stays black; only the glow and the rays light it.
      const near = paper ? [] : stars.map((s) => ({ i: s.i, light: g2((x - s.x) * (W / H), y - s.y, 0.00009) })).filter((s) => s.light > 0.01);
      // Gold belongs to the diamond and the written line, so the paper stays under it.
      const page = by > 0.23 ? Math.min(0.49, L * 0.74) : L;
      cells.push({ L: paper ? page : Math.max(0, L - 0.115) * smooth(0.47, 0.62, x), bx, by, a, written, near });
    }
  function frame(n) {
    const t = (n / FRAMES) * LOOP;
    // Whole at first, for whoever sees only one frame; then it writes itself again.
    const write = t < LOOP * 0.5 ? 1 : (t / LOOP - 0.5) * 2;
    const scene = (x, y) => {
      const cell = cells[Math.floor(y * ROWS) * COLS + Math.floor(x * COLS)];
      if (cell.written) {
        const L = book(cell.bx, cell.by, write / 0.35 - 1e-6, line, cell.a);
        return L > 1 ? L : Math.min(0.49, L * 0.74);
      }
      let L = cell.L;
      for (const { i, light } of cell.near) L = Math.max(L, (0.3 + 0.16 * Math.sin((2 * Math.PI * (1 + (i % 3)) * n) / FRAMES + i)) * light);
      return L;
    };
    paint(ctx, scene, W, H, 4, 'night');
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = css('--lapis');
    ctx.font = '600 21px "Mona Sans Variable"';
    ctx.fontStretch = 'semi-condensed';
    ctx.letterSpacing = '4px';
    ctx.fillText('ENGLISH ON SCREEN. VIETNAMESE BENEATH.', 98, 212);
    ctx.fillStyle = css('--ink');
    ctx.font = '500 158px "Cormorant Garamond"';
    ctx.letterSpacing = '-3px';
    ctx.fillText('Blue Codex', 90, 356);
    ctx.fillStyle = css('--gold');
    ctx.fillRect(98, 394, 4 * 30, 4);
    ctx.fillStyle = css('--ink-muted');
    ctx.font = '500 44px "Cormorant Garamond"';
    ctx.letterSpacing = '0px';
    ctx.fillText('The codex that knows the story.', 97, 462);
    return png(banner);
  }

  // --- three small pictures -------------------------------------------------------
  const TILE = { w: 560, h: 420, cell: 4 };
  const a = TILE.w / TILE.h;
  /** Below 0 inside a rounded box. */
  const box = (x, y, cx, cy, w, h, r) => {
    const dx = Math.abs(x - cx) - w + r, dy = Math.abs(y - cy) - h + r;
    return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
  };
  const segment = (x, y, [x1, y1], [x2, y2]) => {
    const k = Math.max(0, Math.min(1, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2)));
    return Math.hypot(x - x1 - k * (x2 - x1), y - y1 - k * (y2 - y1));
  };
  const scenes = {
    // The brief: a constellation of who knows whom.
    know(x, y) {
      const S = [[-0.42, 0.18], [-0.2, -0.16], [0.04, 0.06], [0.3, -0.24], [0.44, 0.14], [0.08, 0.32]];
      let L = 0.16 * g2(x, y, 0.16);
      for (const [p, q] of [[0, 1], [1, 2], [2, 3], [3, 4], [2, 5], [2, 4], [0, 2]]) if (segment(x, y, S[p], S[q]) < 0.0055) L = 0.4;
      S.forEach(([sx, sy], n) => {
        const d = Math.abs(x - sx) + Math.abs(y - sy);
        L = Math.max(L, 0.42 * g2(x - sx, y - sy, 0.006));
        if (d < (n === 2 ? 0.085 : 0.045)) L = n === 2 ? 1.08 : 0.5;
        if (n === 2 && Math.min(Math.abs(x - sx), Math.abs(y - sy)) < 0.006 && d > 0.11 && d < 0.17) L = 1.08;
      });
      return L;
    },
    // Reading: a speech bubble under a lens.
    read(x, y) {
      let L = 0.18 * g2(x, y, 0.2);
      const bubble = Math.min(box(x, y, -0.05, -0.07, 0.42, 0.24, 0.05), x > -0.32 && x < -0.18 && y > 0.1 && y < 0.17 + (x + 0.32) * -0.9 + 0.13 ? -0.01 : 1);
      if (bubble < 0) L = 0.44 - 0.1 * (x + 0.05) - 0.12 * (y + 0.07);
      const row = (y + 0.21) / 0.085;
      const long = [0.6, 0.66, 0.38][Math.floor(row)];
      const text = bubble < 0 && row >= 0 && row < 3 && row % 1 < 0.42 && x > -0.38 && x < -0.38 + long && (x * 9.7 + Math.floor(row) * 0.37 + 9) % 1 > 0.16;
      if (text) L = 0.03;
      const d = Math.hypot(x - 0.2, y - 0.04);
      if (d < 0.19) L = text ? 0 : 0.5;
      if (d >= 0.19 && d < 0.222) L = 1.08;
      if (segment(x, y, [0.365, 0.205], [0.49, 0.33]) < 0.032) L = 1.08;
      return L;
    },
    // Playing: the picture, and one gold line under it.
    show(x, y) {
      let L = 0.14 * g2(x, y, 0.22);
      const screen = box(x, y, 0, -0.03, 0.52, 0.31, 0.03);
      if (screen < 0) L = 0.5;
      if (screen < -0.022) {
        L = 0.17 + 0.25 * g2(x - 0.16, y + 0.17, 0.05);
        if (Math.hypot(x - 0.16, y + 0.17) < 0.06) L = 0.5;
        const hill = 0.02 - 0.09 * Math.sin(x * 5 + 1) - 0.03 * Math.sin(x * 13);
        if (y > hill) L = 0.4 - (y - hill) * 1.1;
        if (x > -0.33 && x < -0.17 && y > -0.13 && y < 0.1) L = 0;
        for (const tx of [-0.34, -0.27, -0.2]) if (Math.abs(x - tx) < 0.022 && y > -0.17 && y < 0.1) L = 0;
        if (Math.abs(x + 0.25) < 0.014 && Math.abs(y + 0.03) < 0.022) L = 0.5;
        if (y > 0.13) L *= 0.35;
      }
      if (Math.abs(y - 0.2) < 0.0145 && Math.abs(x) < 0.33 && (x * 5.3 + 9.1) % 1 > 0.13) L = 1.08;
      if (Math.abs(x) < 0.05 && y > 0.28 && y < 0.34) L = 0.42;
      if (Math.abs(x) < 0.17 && y >= 0.34 && y < 0.365) L = 0.48;
      return L;
    },
  };
  const tiles = {};
  for (const [name, scene] of Object.entries(scenes)) {
    const c = canvas(TILE.w, TILE.h);
    paint(c.getContext('2d'), (x, y) => scene((x - 0.5) * a, y - 0.5), TILE.w, TILE.h, TILE.cell, 'field');
    tiles[name] = png(c);
  }
  window.bannerFrame = frame;
  return tiles;
}

const work = mkdtempSync(join(tmpdir(), 'blue-codex-art-'));
mkdirSync(MEDIA, { recursive: true });
const out = (name) => fileURLToPath(new URL(name, MEDIA));
await withPage({ width: 1280, height: 800 }, async ({ send, run, until }) => {
  await send('Page.navigate', { url: `${APP}/play` });
  await until(`document.readyState === 'complete' && document.querySelector('section')`);
  const tiles = await run(`(${studio})(${FPS * LOOP_S}, ${LOOP_S})`);
  for (let n = 0; n < FPS * LOOP_S; n++) writeFileSync(join(work, `${String(n).padStart(3, '0')}.png`), Buffer.from(await run(`bannerFrame(${n})`), 'base64'));
  for (const [name, data] of Object.entries(tiles)) writeFileSync(out(`${name}.png`), Buffer.from(data, 'base64'));
});
const { status, stderr } = spawnSync('ffmpeg', ['-y', '-v', 'error', '-framerate', String(FPS), '-i', join(work, '%03d.png'), '-c:v', 'libwebp_anim', '-lossless', '1', '-compression_level', '4', '-loop', '0', out('banner.webp')], { encoding: 'utf8' });
if (status) throw new Error(stderr);
rmSync(work, { recursive: true });
