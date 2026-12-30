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

/**
 * In the page: for each line of words of the open spread, how far the middle of its drawn
 * ink is from the middle of its sharp ink. `shot` is a picture of the sharp words alone.
 */
const compare = async (shot, scale, n) => {
  const image = new Image();
  image.src = `data:image/png;base64,${shot}`;
  await image.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(image, 0, 0);
  const px = g.getImageData(0, 0, canvas.width, canvas.height).data;
  const middle = (x0, y0, x1, y1, ink) => {
    let sum = 0, sx = 0, sy = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const v = ink(x, y);
      sum += v; sx += v * (x + 0.5); sy += v * (y + 0.5);
    }
    return sum ? [sx / sum, sy / sum] : null;
  };
  const { readLines } = await import('/src/lib/shared/paper/paint.ts');
  const found = [];
  const spread = [...document.querySelectorAll('.spread')].find((e) => !e.classList.contains('hidden'));
  [...spread.querySelectorAll('.bc-paper')].forEach((page, i) => {
    const picture = window.devBook.pictures().get(`${n}${'LR'[i]}`);
    const r = page.getBoundingClientRect();
    const cell = page.offsetWidth / picture.w;
    for (const line of readLines(page)) {
      // Without the rows of ink that a line above may reach into.
      const box = [line.x - 4, line.top + line.height * 0.15, page.offsetWidth, line.top + line.height];
      // Only as far as the line itself: other stamps have names at the same height.
      g.font = line.font;
      box[2] = line.x + g.measureText(line.text).width + 4;
      if (r.top + box[3] > innerHeight - 48) continue;
      const drawn = middle(...box.map((v) => Math.round(v / cell)), (x, y) => {
        const at = (y * picture.w + x) * 2;
        return Math.abs(picture.data[at] - picture.data[at + 1]);
      });
      const [left, top] = [r.left * scale, r.top * scale];
      const whole = [left + box[0] * scale, top + box[1] * scale, left + box[2] * scale, top + box[3] * scale].map(Math.round);
      const sharp = middle(...whole, (x, y) => Math.abs(px[(y * canvas.width + x) * 4] - 255));
      if (!drawn || !sharp) { found.push({ text: line.text, off: null }); continue; }
      const dx = drawn[0] * cell - (sharp[0] - left) / scale;
      const dy = drawn[1] * cell - (sharp[1] - top) / scale;
      found.push({ text: line.text, off: [dx, dy] });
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
      await wait(1200);
      if (folder) writeFileSync(join(folder, `${width}x${height}-${n}.png`), Buffer.from(await shot(), 'base64'));
      // In a wide window the opening stays in dots: it has no sharp words to compare.
      if (n === 0 && width >= 1700) continue;
      // The sharp words alone, all in one colour, on a flat ground.
      await run(`{ const s = document.createElement('style'); s.id = 'plain';
        s.textContent = 'canvas { visibility: hidden !important } .book, body { background: white !important } .spread { opacity: 1 !important } .bc-paper * { color: black !important }';
        document.head.append(s) }`);
      await wait(200);
      const lines = await run(`(${compare})(${JSON.stringify(await shot())}, ${scale}, ${n})`);
      await run(`document.getElementById('plain').remove()`);
      const off = lines.filter((l) => !l.off || l.off.some((v) => Math.abs(v) > LIMIT));
      const most = Math.max(...lines.flatMap((l) => l.off ?? []).map(Math.abs));
      console.log(`${width}x${height} at ${scale * 100} %, spread ${n}: ${lines.length} lines, at most ${most.toFixed(2)} px off`);
      for (const l of off) console.log(`  too far: "${l.text}" ${l.off?.map((v) => v.toFixed(2)) ?? 'not drawn'}`);
      bad += off.length + (lines.length ? 0 : 1);
    }
  });
// This one starts the frontend, if it does not run yet; the others use it, side by side.
await withPage({ width: 400, height: 300 }, async () => {
  await Promise.all(SIZES.map(check));
});
if (bad) {
  console.error(`${bad} lines are more than ${LIMIT} px off.`);
  process.exitCode = 1;
}
