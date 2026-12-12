# ADR-0025: The app draws its own window frame, and only the content box scrolls

- **Status:** Accepted
- **Date:** 2026-12-12
- **Deciders:** Hieu (owner); Claude (builder's call, correctable)

## Context

The window had the Windows system frame: a light grey title bar with its own
caption buttons above the app's TopBar, then a 1 px line under the TopBar. Hieu
wanted the bar to be "on the same object with the app body", as Spotify does:
the brand, the sections and the window buttons in one night-blue strip that
is part of the page. The page also scrolled the whole window, so the bar
scrolled away and the system scroll bar (grey, rounded) broke the look.

## Decision

1. **No system frame.** `tauri.conf.json` sets `"decorations": false` (and a
   minimum size, 960 × 600). The app's `TopBar` is the title bar: 44 px
   (`--titlebar-h`), the `--night-100` page surface, no line under it.
2. **The bar is the drag handle.** The bar element and its empty spacer carry
   `data-tauri-drag-region`: dragging moves the window, a double click
   maximises it. Links and buttons stay ordinary controls.
3. **The window buttons are the app's** (`app/WindowControls.svelte`):
   Minimise, Maximise/Restore, Close through `@tauri-apps/api/window`.
   `core:default` (in the capability `default.json`) already allows reading
   the window state (`isMaximized`), listening for resizes, and the double
   click on a drag region (`allow-internal-toggle-maximize`). The capability
   adds the four window actions it does not: `core:window:allow-minimize`,
   `-toggle-maximize`, `-close` and `-start-dragging`.
4. **Only the content box scrolls.** `html` and `body` never scroll; the
   layout's `.content` box under the bar does, with the dithered scroll bar
   (`app.css`) and the eased mouse wheel (`shared/ui/easedWheel.ts`).

## Alternatives considered

- **Keep the system frame and restyle the TopBar** — two stacked bars and a
  grey strip in a night-blue app; it is the thing Hieu asked to remove.
- **`titleBarStyle: "Overlay"`** — macOS only; Windows has no equivalent in
  Tauri 2.
- **Let the window scroll and pin the bar with `position: sticky`** — the
  scroll bar would run past the title bar up to the window edge, and the
  bar would need its own background over the scrolling page.

## Consequences

- Windows' snap layouts flyout on hovering Maximise is lost (the button is
  ours, not the system's). Aero Snap by dragging still works, and so do
  Win+arrow keys.
- Anything that listens for scrolling must listen on the layout's `.content`
  box, not `window`. SvelteKit's own scroll reset no longer reaches it, so
  the layout scrolls `.content` to the top after each navigation (back and
  forward included: the old position is not restored).
- Full-height layouts measure from under the bar (`100vh - var(--titlebar-h)`).
- Under Vite alone in a browser there is no Tauri window: the buttons render
  and do nothing.
