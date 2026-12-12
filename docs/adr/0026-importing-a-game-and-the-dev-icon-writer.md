# ADR-0026: Importing a game through the folder picker, and the dev-only icon writer

- **Status:** Accepted
- **Date:** 2026-12-12
- **Deciders:** Hieu (owner); Claude (builder's call, correctable)

## Context

Until now a game reached the app by hand: copy its folder into
`%APPDATA%\dev.hieu.bluecodex\games\` from a PowerShell opened from the Start
menu (a shell inside the Claude app writes into a private copy of AppData the
app cannot see). The Library gets an "Add a game" card so Hieu can do it from
the app. Separately, the app icon and favicon are now the dithered codex logo,
and they must be written as real files (`icon.ico`, several PNGs) from a
picture drawn in the browser.

## Decision

1. **Folder picker through the official Tauri dialog plugin.** The app crate
   depends on the Rust crate `tauri-plugin-dialog` (which brings
   `tauri-plugin-fs` and the `rfd` dialog crate as its own dependencies), the
   frontend on the npm package `@tauri-apps/plugin-dialog` (only the JS
   bindings). The capability
   `dialog:allow-open` is added to `capabilities/default.json`; nothing else
   of the plugin is allowed. The picker returns a **path**, and only the path
   crosses to Rust.
2. **The copy happens in the core crate, not the frontend.** `import_game`
   (command) calls `GameLibrary::import` (`blue-codex-core/src/library/import.rs`).
   It refuses, with a plain sentence the UI shows as is: a folder name that is
   not a valid game id, a folder with no `game.json`, and an id that already
   exists (an existing game is never overwritten). Otherwise it copies into a
   hidden `games/.import-<id>` (symlinks skipped) and **renames** it to
   `games/<id>`; on any error the temp folder is removed. The library never
   shows a half-copied game, and `list()` ignores `.import-*` because a dot is
   not a legal id character.
3. **A dev-only icon writer.** The route `/dev/icons` draws the dithered logo
   at every icon size and posts the bytes to `POST /__dev/icons/<name>`, a
   Vite plugin (`frontend/vite-plugins/devIconWriter.js`) that writes the
   files into `backend/crates/blue-codex-app/icons/` and
   `frontend/static/favicon.png`. It is hardened because a dev server on
   localhost is reachable by any web page the browser opens: it exists only
   under `vite dev` (`apply: 'serve'`, never in a build), accepts POST only,
   writes only the seven names on a fixed allow-list, caps the body at 2 MB,
   and requires `Host`, and `Origin` when the browser sends one, to be the dev server's own address
   (`localhost:<port>`, `127.0.0.1:<port>`, or `TAURI_DEV_HOST`), which also
   defeats DNS rebinding.

## Alternatives considered

- **A browser folder input (`<input webkitdirectory>`)** — it hands the page
  file contents, not a path, so every file of the game would travel through
  the frontend and back. The dialog plugin gives a path and Rust copies.
- **Copy in place, no temp folder** — a failure half-way leaves a broken game
  in the library. Temp-then-rename makes the import all or nothing.
- **Overwrite an existing game** — could silently destroy a Brief and its cover
  that Hieu has corrected; refusing is safer and the sentence says why.
- **Draw each icon size by hand, or `tauri icon` from a committed 1024 px
  PNG** — a generated binary in git per change, and the live logo drawing
  would exist twice. Writing from the one drawing keeps a single source.
- **Save the icons through a download and copy them by hand** — error prone
  (seven files, two folders). A write-only dev endpoint is small once locked
  down as above.

## Consequences

- The app now ships a second Tauri plugin and one new permission; any other
  dialog or file-system use needs its own capability entry.
- Importing needs no PowerShell: the app writes into its own app data folder,
  so it is not affected by the redirected AppData of the Claude terminal
  (when the app is started from there, it still sees only that copy).
- The icon writer is not part of the product: it is dev tooling, absent from
  the installer. Regenerating the icons means running `npm run dev` and
  clicking "Write icon files" on `/dev/icons`
  (see `frontend/docs/dithering_guidelines.md`, "Making the app icon").
- Keep true: any new path the writer accepts must be added to the allow-list
  deliberately; the Host/Origin check must stay.
