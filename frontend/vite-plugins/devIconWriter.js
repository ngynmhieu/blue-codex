// @ts-nocheck -- Node-only file; the project has no @types/node (see vite.config.js).
/**
 * Dev-only Vite plugin: lets the /dev/icons page write the app icon files into the repo.
 * `POST /__dev/icons/<name>` with a name from the fixed allow-list writes the request
 * body to the icon folder of the Tauri app (or to static/favicon.png). It exists only
 * under `vite dev` (`apply: 'serve'`), so it never runs in a build. See
 * frontend/docs/dithering_guidelines.md, "Making the app icon".
 */
import { mkdir, writeFile } from 'node:fs/promises';

const ICONS_DIR = new URL('../../backend/crates/blue-codex-app/icons/', import.meta.url);
const FAVICON = new URL('../static/favicon.png', import.meta.url);
const PREFIX = '/__dev/icons/';
const MAX_BYTES = 2 * 1024 * 1024;

/** The only names the endpoint accepts, each with the file it writes. */
const ALLOWED = new Map([
  ['32x32.png', new URL('32x32.png', ICONS_DIR)],
  ['64x64.png', new URL('64x64.png', ICONS_DIR)],
  ['128x128.png', new URL('128x128.png', ICONS_DIR)],
  ['128x128@2x.png', new URL('128x128@2x.png', ICONS_DIR)],
  ['icon.png', new URL('icon.png', ICONS_DIR)],
  ['icon.ico', new URL('icon.ico', ICONS_DIR)],
  ['favicon.png', FAVICON],
]);

/** @returns {import('vite').Plugin} */
export function devIconWriter() {
  return {
    name: 'blue-codex-dev-icon-writer',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url ?? '';
        if (!url.startsWith(PREFIX)) return next();
        // The raw name is looked up as is: an encoded or malformed name is simply not in the list.
        const target = ALLOWED.get(url.slice(PREFIX.length).split('?')[0]);
        if (req.method !== 'POST' || !target) {
          res.statusCode = 404;
          res.end('Not found');
          return;
        }
        // Same-origin only, so a web page cannot overwrite the icons while the dev server runs.
        const origin = req.headers.origin;
        if (origin && origin !== `http://${req.headers.host}`) {
          res.statusCode = 403;
          res.end('Forbidden');
          return;
        }
        /** @type {Buffer[]} */
        const chunks = [];
        let size = 0;
        let tooBig = false;
        req.on('data', (chunk) => {
          size += chunk.length;
          if (size > MAX_BYTES) tooBig = true;
          else chunks.push(chunk);
        });
        req.on('end', async () => {
          if (tooBig) {
            res.statusCode = 413;
            res.end('Too large');
            return;
          }
          try {
            await mkdir(new URL('./', target), { recursive: true });
            await writeFile(target, Buffer.concat(chunks));
            res.statusCode = 200;
            res.end('ok');
          } catch (e) {
            res.statusCode = 500;
            res.end(String(e));
          }
        });
      });
    },
  };
}
