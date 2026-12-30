// Starts the frontend and a headless Chrome with an empty profile, and talks to
// one page of it. Used by film.mjs, art.mjs and
// ../book/check.mjs; needs no packages. CHROME is its path, CHROME_FLAGS more flags.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const ROOT = new URL('../../', import.meta.url);
export const APP = 'http://127.0.0.1:1420';
export const MEDIA = new URL('docs/media/', ROOT);
export const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';

/** Runs `work(page)`, and closes Chrome and the frontend afterwards. A frontend that already runs is used and left running. */
export async function withPage({ width, height, scale = 1 }, work) {
  if (!existsSync(CHROME)) throw new Error(`No Chrome at ${CHROME}. Set CHROME to its path.`);
  const running = await up();
  if (running && !(await (await fetch(APP)).text()).includes('Blue Codex')) throw new Error('Something else uses port 1420.');
  const vite = running ? null : spawn(process.execPath, ['../node_modules/vite/bin/vite.js', 'dev'], { cwd: new URL('frontend/', ROOT), stdio: 'ignore' });
  const profile = mkdtempSync(join(tmpdir(), 'blue-codex-film-'));
  const chrome = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--mute-audio',
    '--autoplay-policy=no-user-gesture-required', `--force-device-scale-factor=${scale}`, `--window-size=${width},${height}`,
    ...(process.env.CHROME_FLAGS?.split(' ') ?? []), 'about:blank',
  ]);
  try {
    while (!(await up())) await wait(200);
    await work(await open(chrome, width, height, scale));
  } finally {
    const closed = new Promise((done) => chrome.once('exit', done));
    chrome.kill();
    vite?.kill();
    await closed;
    await wait(500);
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
}

const up = () => fetch(APP).then((r) => r.ok, () => false);

async function open(chrome, width, height, scale) {
  const address = await new Promise((found) => {
    let said = '';
    chrome.stderr.on('data', (text) => {
      said += text;
      const m = /DevTools listening on ws:\/\/([^/]+)/.exec(said);
      if (m) found(m[1]);
    });
  });
  const pages = await (await fetch(`http://${address}/json`)).json();
  const socket = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
  await new Promise((done) => (socket.onopen = done));

  let last = 0;
  const waiting = new Map();
  const listeners = new Map();
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (!m.id) return listeners.get(m.method)?.(m.params);
    const { done, fail } = waiting.get(m.id);
    waiting.delete(m.id);
    if (m.error) fail(new Error(m.error.message));
    else done(m.result);
  };
  socket.onclose = () => waiting.forEach(({ fail }) => fail(new Error('Chrome closed the page.')));
  const send = (method, params = {}) =>
    new Promise((done, fail) => {
      waiting.set(++last, { done, fail });
      socket.send(JSON.stringify({ id: last, method, params }));
    });
  /** The value of an expression in the page; promises are awaited. */
  const run = async (expression) => {
    const { result, exceptionDetails: e } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (e) throw new Error(e.exception?.description ?? e.text);
    return result.value;
  };
  const until = async (expression) => {
    for (let n = 0; n < 300; n++) {
      if (await run(expression).catch(() => false)) return;
      await wait(100);
    }
    throw new Error(`Never happened: ${expression}`);
  };
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
  return { send, run, until, on: (method, hear) => listeners.set(method, hear) };
}
