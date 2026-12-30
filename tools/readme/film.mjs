// node tools/readme/film.mjs: films a walk through the app (see README.md here).
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP, MEDIA, wait, withPage } from './chrome.mjs';

/** The picture of Play then fills the window: 720 high, and the title bar. */
const SIZE = { width: 1280, height: 764, scale: 1.5 };
const FPS = 30;
const CURSOR = `addEventListener('DOMContentLoaded', () => {
  const c = document.createElement('div');
  c.id = 'cursor';
  c.innerHTML = '<svg width="24" height="28" viewBox="0 0 24 28"><path d="M2 2v20l5.5-5 3.6 8.2 3.8-1.7-3.6-8H19z" fill="#ece6d6" stroke="#080c1d" stroke-width="1.6"/></svg>';
  c.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;pointer-events:none;transition:opacity .4s;transform:translate(900px,500px)';
  document.documentElement.append(c);
  addEventListener('mousemove', (e) => { c.style.transform = 'translate(' + (e.clientX - 2) + 'px,' + (e.clientY - 2) + 'px)'; }, true);
});`;

const frames = mkdtempSync(join(tmpdir(), 'blue-codex-frames-'));
const taken = [];

await withPage(SIZE, async ({ send, run, until, on }) => {
  let mouse = { x: 900, y: 500 };
  const mouseEvent = (type, more = {}) => send('Input.dispatchMouseEvent', { type, ...mouse, ...more });
  async function move(x, y, ms = 700) {
    const from = mouse;
    const began = performance.now();
    for (let k = 0; k < 1; ) {
      k = Math.min(1, (performance.now() - began) / ms);
      const e = k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2;
      mouse = { x: from.x + (x - from.x) * e, y: from.y + (y - from.y) * e };
      await mouseEvent('mouseMoved');
      await wait(12);
    }
  }
  /** The middle of the first element that matches and has the text. */
  const find = (selector, text = '') =>
    run(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.includes(${JSON.stringify(text)}));
      const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  async function click(selector, text, ms) {
    const { x, y } = await find(selector, text);
    await move(x, y, ms);
    await wait(180);
    await mouseEvent('mousePressed', { button: 'left', clickCount: 1 });
    await mouseEvent('mouseReleased', { button: 'left', clickCount: 1 });
  }
  async function scroll(by, notches) {
    for (let n = 0; n < notches; n++) {
      await mouseEvent('mouseWheel', { deltaX: 0, deltaY: by });
      await wait(130);
    }
  }

  await send('Page.addScriptToEvaluateOnNewDocument', { source: readFileSync(new URL('sample.js', import.meta.url), 'utf8') + CURSOR });
  await send('Page.navigate', { url: APP });
  await until(`document.querySelectorAll('button.mini').length === 3`);
  // The development server prepares each page at its first visit; not on film.
  for (const path of ['/games/the-silver-spoon', '/play/the-silver-spoon', '/']) {
    await send('Page.navigate', { url: APP + path });
    await until(`document.readyState === 'complete' && document.querySelector('main, section')`);
    await wait(2500);
  }
  await mouseEvent('mouseMoved');

  on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    void send('Page.screencastFrameAck', { sessionId });
    const file = join(frames, `${String(taken.length).padStart(5, '0')}.jpg`);
    writeFileSync(file, Buffer.from(data, 'base64'));
    taken.push({ file, at: metadata.timestamp });
  });
  await send('Page.startScreencast', { format: 'jpeg', quality: 95, everyNthFrame: 1 });

  // The Library: another game by its small cover, back again, and in.
  await wait(900);
  await click('button[aria-label="Lanterns over Hollow Bay"]', '', 900);
  await wait(1800);
  await click('button[aria-label="The Silver Spoon"]', '', 700);
  await wait(1800);
  await click('a.open', '', 900);
  await until(`document.querySelector('[role=listbox]')`);
  await wait(1500);
  // The game's page: who is who, the words, the story and its lamps.
  await scroll(100, 6);
  await wait(900);
  await click('.star', 'Maid', 800);
  await wait(1700);
  await click('.star', 'Cook', 700);
  await wait(1900);
  await click('[role=tab]', 'Words', 800);
  await wait(1900);
  await click('[role=tab]', 'Story', 500);
  await wait(900);
  const next = await find('.head', 'Chapter 2');
  await move(next.x - 200, next.y, 800);
  await wait(1100);
  await click('.head', 'Chapter 2', 300);
  await wait(1900);
  // Play, straight from the page.
  await scroll(-100, 14);
  await wait(700);
  const play = await find('.play');
  await move(play.x, play.y, 900);
  // The console comes together.
  await wait(900);
  await click('.play', 'Play', 100);
  await until(`window.sceneTime() > 0`);
  await run(`document.getElementById('cursor').style.opacity = 0`);
  // The third line is on the screen: what the app has read, beside the game.
  await until(`window.sceneTime() > window.sceneLines[2].start`);
  await run(`document.getElementById('cursor').style.opacity = 1`);
  await click('button[aria-label="What the app reads"]', '', 900);
  await wait(500);
  await move(560, 420, 700);
  await run(`document.getElementById('cursor').style.opacity = 0`);
  await until(`window.sceneTime() > window.sceneEnds - 300`);
  await send('Page.stopScreencast');
});

// Each frame stays until the next one came.
const list = taken.map(({ file, at }, n) => `file '${file.replaceAll('\\', '/')}'\nduration ${((taken[n + 1]?.at ?? at + 0.04) - at).toFixed(4)}`);
writeFileSync(join(frames, 'list.txt'), list.join('\n'));
const length = taken.at(-1).at - taken[0].at;
console.log(`${taken.length} frames, ${length.toFixed(1)} s, ${(taken.length / length).toFixed(1)} a second`);

mkdirSync(MEDIA, { recursive: true });
const out = (name) => fileURLToPath(new URL(name, MEDIA));
const ffmpeg = (...args) => {
  const { status, stderr } = spawnSync('ffmpeg', ['-y', '-v', 'error', ...args], { encoding: 'utf8' });
  if (status) throw new Error(stderr);
};
const film = ['-f', 'concat', '-safe', '0', '-i', join(frames, 'list.txt')];
// No fade at the start: the first frame is what a still preview shows.
const fade = `fade=t=out:st=${(length - 0.6).toFixed(2)}:d=0.6:color=0x0e1530`;
ffmpeg(...film, '-vf', `fps=${FPS},${fade},format=yuv420p`, '-c:v', 'libx264', '-crf', '20', '-preset', 'slow', '-movflags', '+faststart', out('walkthrough.mp4'));
ffmpeg('-i', out('walkthrough.mp4'), '-vf', 'fps=12,scale=960:-1:flags=lanczos', '-c:v', 'libwebp_anim', '-q:v', '62', '-compression_level', '5', '-loop', '0', out('walkthrough.webp'));
rmSync(frames, { recursive: true });
