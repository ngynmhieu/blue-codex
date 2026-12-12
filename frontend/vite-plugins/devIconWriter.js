// @ts-nocheck -- Node-only file; the project has no @types/node (see vite.config.js).
/**
 * Dev-only Vite plugin: lets the /dev/icons page write the app icon files into the repo.
 * `POST /__dev/icons/<name>` with a name from the fixed allow-list writes the request
 * body to the icon folder of the Tauri app (or to static/favicon.png). It exists only
 * under `vite dev` (`apply: 'serve'`), so it never runs in a build. See
 * frontend/docs/dithering_guidelines.md, "Making the app icon".
 */
import { mkdir, writeFile } from 'node:fs/promises';
import process from 'node:process';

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
      // The dev server's own addresses. Host, and Origin when sent, must be one of these, so
      // a web page (even one whose DNS name was rebound to 127.0.0.1) cannot write icons.
      const port = server.config.server.port ?? 1420;
      const own = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);
      if (process.env.TAURI_DEV_HOST) own.add(`${process.env.TAURI_DEV_HOST}:${port}`);
      server.middlewares.use((req, res, next) => {
        const url = req.url ?? '';
        if (!url.startsWith(PREFIX)) return next();
        // The raw name is tried first, then the decoded one (the page sends `128x128%402x.png`).
        // A malformed escape is just an unknown name. Only allow-listed names ever match.
        const raw = url.slice(PREFIX.length).split('?')[0];
        let decoded = raw;
        try {
          decoded = decodeURIComponent(raw);
        } catch {
          // keep the raw name
        }
        const target = ALLOWED.get(raw) ?? ALLOWED.get(decoded);
        if (req.method !== 'POST' || !target) {
          res.statusCode = 404;
          res.end('Not found');
          return;
        }
        // Host, and Origin when sent, must be the dev server's own address: a foreign Host
        // (DNS rebinding) or a foreign Origin (a cross-site page) is refused.
        const origin = req.headers.origin;
        const originHost = origin ? origin.replace(/^[a-z]+:\/\//i, '') : undefined;
        if (!own.has(req.headers.host ?? '') || (originHost !== undefined && !own.has(originHost))) {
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
