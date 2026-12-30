// node tools/book/check.mjs [folder]: opens /dev/book at several sizes and compares the
// words drawn on the paper with the sharp ones (frontend/docs/paper_guidelines.md).
// With a folder it also saves a picture of each spread there.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { APP, wait, withPage } from '../readme/chrome.mjs';

/** Width and height of the window's inside, and the scaling. */
const SIZES = [
  [2560, 1440, 1],
  [1280, 804, 1],
  [960, 648, 1],
  [1463, 842, 1.75],
];
/** The most that a drawn line may stand off its sharp one, in CSS pixels. */
const LIMIT = 0.5;
/** It looks for the best place so far around, in CSS pixels. */
const REACH = 4;
/** Less alike than this, and the words are not the same ones (1 is the same shape). */
const ALIKE = 0.8;

/**
 * In the page: for each line of words of the open spread, how far its drawn ink must be
 * moved to lie best on its sharp ink. `shot` is a picture of the sharp words alone.
 *
 * It compares shapes: how much ink there is in each column (or row), once from the page's
 * picture and once from the screen, slid over each other. Comparing the middles of the ink
 * instead misleads, because the system may write some strokes stronger than others.
 */
const compare = async (shot, scale, n, reach) => {
  const image = new Image();
  image.src = `data:image/png;base64,${shot}`;
  await image.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(image, 0, 0);
  const px = g.getImageData(0, 0, canvas.width, canvas.height).data;
  // Green: with coloured edges (ClearType) it is the middle of the pixel.
  const sharp = (x, y) => (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height ? 0 : 255 - px[(y * canvas.width + x) * 4 + 1]);

  /** Likeness of two rows of numbers, 1 is the same shape. */
  const alike = (a, b) => {
    const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
    const [ma, mb] = [mean(a), mean(b)];
    let [ab, aa, bb] = [0, 0, 0];
    a.forEach((v, i) => { ab += (v - ma) * (b[i] - mb); aa += (v - ma) ** 2; bb += (b[i] - mb) ** 2; });
    return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
  };
  /** Ink up to a place between pixels, from the sums up to each. */
  const upTo = (sums, v) => {
    const i = Math.max(0, Math.min(sums.length - 2, Math.floor(v)));
    return sums[i] + (sums[i + 1] - sums[i]) * Math.max(0, Math.min(1, v - i));
  };
  /**
   * `drawn` has a number for each cell. `ink(i)` is the sharp ink in the pixel `i` along the same
   * way; the first cell begins at pixel `from` and is `step` pixels long. In CSS pixels.
   */
  const slide = (drawn, ink, from, step) => {
    const first = Math.floor(from - reach * scale) - 1;
    const sums = [0];
    for (let i = first; i < from + drawn.length * step + reach * scale + 1; i++) sums.push(sums.at(-1) + ink(i));
    let best = { like: -1, off: 0 };
    for (let off = -reach; off <= reach + 1e-9; off += 0.05) {
      const at = (i) => upTo(sums, from - first + i * step + off * scale);
      const like = alike(drawn, drawn.map((_, i) => at(i + 1) - at(i)));
      if (like > best.like) best = { like, off: -off };
    }
    return best;
  };
  const range = (a, b) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i);
  const total = (list, f) => list.reduce((s, v) => s + f(v), 0);

  const { readLines } = await import('/src/lib/shared/paper/paint.ts');
  const found = [];
  const spread = [...document.querySelectorAll('.spread')].find((e) => !e.classList.contains('hidden'));
  [...spread.querySelectorAll('.bc-paper')].forEach((page, i) => {
    const picture = window.devBook.pictures().get(`${n}${'LR'[i]}`);
    const r = page.getBoundingClientRect();
    const cell = page.offsetWidth / picture.w;
    const step = cell * scale;
    const drawn = (x, y) => Math.abs(picture.data[(y * picture.w + x) * 2] - picture.data[(y * picture.w + x) * 2 + 1]);
    for (const line of readLines(page)) {
      if (r.top + line.top + line.height > innerHeight - 48) continue;
      g.font = line.font;
      const width = g.measureText(line.text).width;
      // Without the rows of ink that a line above may reach into.
      const rows = range(Math.round((line.top + line.height * 0.15) / cell), Math.round((line.top + line.height) / cell));
      const all = range(Math.max(0, Math.floor((line.x - 4) / cell)), Math.min(picture.w, Math.ceil((line.x + width + 4) / cell)));
      const pixels = (cells, from) => range(Math.round(from + cells[0] * step), Math.round(from + (cells.at(-1) + 1) * step));
      const [left, top] = [r.left * scale, r.top * scale];
      const down = pixels(rows, top);
      // A long line in three parts: its beginning may fit where its end does not.
      const parts = width < 120 ? 1 : 3;
      const across = range(0, parts).map((p) => {
        const cells = all.slice(Math.floor((all.length * p) / parts), Math.floor((all.length * (p + 1)) / parts));
        return slide(cells.map((x) => total(rows, (y) => drawn(x, y))), (x) => total(down, (y) => sharp(x, y)), left + cells[0] * step, step);
      });
      const beside = pixels(all, left);
      const high = slide(rows.map((y) => total(all, (x) => drawn(x, y))), (y) => total(beside, (x) => sharp(x, y)), top + rows[0] * step, step);
      const off = [across.map((a) => a.off).sort((a, b) => Math.abs(b) - Math.abs(a))[0], high.off];
      found.push({ text: line.text, off, like: Math.min(high.like, ...across.map((a) => a.like)) });
    }
  });
  return found;
};

const folder = process.argv[2];
if (folder) mkdirSync(folder, { recursive: true });
let bad = 0;
const check = ([width, height, scale]) =>
  withPage({ width, height, scale }, async ({ send, run, until }) => {
    const shot = async () => (await send('Page.captureScreenshot', { format: 'png' })).data;
    await send('Page.navigate', { url: `${APP}/dev/book` });
    await until(`window.devBook?.pictures().size === 4`);
    for (const n of [0, 1]) {
      await run(`window.devBook.open(${n})`);
      await wait(n ? 3500 : 1200); // One of the invented covers is slow.
      if (folder) writeFileSync(join(folder, `${width}x${height}-${n}.png`), Buffer.from(await shot(), 'base64'));
      // In a wide window the opening stays in dots: it has no sharp words to compare.
      if (n === 0 && width >= 1700) continue;
      // The sharp words alone, all in one colour, on a flat ground.
      await run(`{ const s = document.createElement('style'); s.id = 'plain';
        s.textContent = 'canvas { visibility: hidden !important } .book, body { background: white !important } .spread { opacity: 1 !important } .bc-paper * { color: black !important }';
        document.head.append(s) }`);
      await wait(200);
      const lines = await run(`(${compare})(${JSON.stringify(await shot())}, ${scale}, ${n}, ${REACH})`);
      await run(`document.getElementById('plain').remove()`);
      const off = lines.filter((l) => l.like < ALIKE || l.off.some((v) => Math.abs(v) > LIMIT));
      const most = Math.max(...lines.flatMap((l) => l.off).map(Math.abs));
      console.log(`${width}x${height} at ${scale * 100} %, spread ${n}: ${lines.length} lines, at most ${most.toFixed(2)} px off, at least ${Math.min(...lines.map((l) => l.like)).toFixed(2)} alike`);
      for (const l of off) console.log(`  too far: "${l.text}" sideways ${l.off[0].toFixed(2)}, down ${l.off[1].toFixed(2)}, alike ${l.like.toFixed(2)}`);
      bad += off.length + (lines.length ? 0 : 1);
    }
  });
// This one starts the frontend, if it does not run yet; the others use it, side by side.
await withPage({ width: 400, height: 300 }, async () => {
  await Promise.all(SIZES.map(check));
});
if (bad) {
  console.error(`${bad} lines are more than ${LIMIT} px off, or not the same shape.`);
  process.exitCode = 1;
}
