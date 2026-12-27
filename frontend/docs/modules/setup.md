# Setup — the window that installs the app (frontend)

## Overview

The only screen of the setup program, at the route `/setup`. The app itself never goes there. It
shows the name, one word to press, and a big codex that opens while Blue Codex is installed. How the
program works: [backend, Setup](../../../backend/docs/modules/setup.md).

```
modules/setup/
├─ api.ts      install, openApp
├─ index.ts    public API (api.ts only)
├─ widgets/    openingCodex: the picture
└─ pages/      SetupPage
```

```mermaid
stateDiagram-v2
  ready: Install (closed)
  working: Installing (the cover turns)
  done: Open (open pages)
  [*] --> ready
  ready --> working
  working --> done
  working --> ready: it did not work; says why, Try again
  done --> [*]: the app starts
```

## Notes

- **The cover turns in about 3 seconds,** though installing often takes less, so that it is seen. It
  stops nearly open and waits when the installer needs longer.
- **While it installs there is no Close button,** so it is not cut off half way.
- **`openingCodex(print, open)`** is a scene for the shared dither engine. `open` says how far the book is
  open (0 to 1). `printCodex` draws the B and the writing once, one mask pixel per dither cell,
  so letters stay clear. It stays in this module because nothing else uses it.
- **No title bar:** the layout leaves `TopBar` out for this route. The whole window can be dragged.
- **Looking at it without building a setup:** `npm run dev`, then `http://localhost:1420/setup` in a browser.
  Install says there that it did not work, because there is no setup program behind it.
