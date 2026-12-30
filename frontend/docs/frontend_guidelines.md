# Frontend guidelines

SvelteKit in SPA mode (`adapter-static`, `ssr = false`), Svelte 5 runes,
TypeScript. It runs inside the Tauri window and talks to the Rust core only
through Tauri commands and events. Four features today: **Library** (the games and
each game's page), **Update** (a comet in the Library when a newer version is out), **Setup** (the window of the setup program, ADR-0035) and **Play** (the capture card's picture with Vietnamese
subtitles, ADR-0022), which starts from a game's page (ADR-0030).

## Layout

```
frontend/
├─ docs/                     this file, styling_guidelines.md, modules/<feature>.md
├─ src/
│  ├─ routes/                URLs only: each +page.svelte mounts one module page
│  │  ├─ +layout.svelte      global CSS; TopBar row + .content scroll box (easeWheel);
│  │  │                      ThresholdOverlay; guardFileDrops
│  │  ├─ +page.svelte        → library (the Library page) with update's UpdateComet in it
│  │  ├─ games/[id]/         → library (a game's page) with play's PlayEntry in it
│  │  ├─ play/[id]/          → play (the game's picture)
│  │  ├─ setup/              → setup (only the setup program shows it; no TopBar)
│  │  └─ dev/                development only: icons, fake-game (go home when installed)
│  └─ lib/
│     ├─ app/                app shell: TopBar (the title bar: brand, status slot, drag
│     │                      region), WindowControls (window buttons), ThresholdOverlay
│     │                      (the page transition), fileDrop (and later global stores, status)
│     ├─ shared/             business-agnostic: api helpers, styles, dither engine, generic ui
│     │  ├─ api/             invoke/listen re-exports, errorText
│     │  ├─ work.svelte.ts   work that closing the app would cut off (an update waits for it)
│     │  ├─ dither/          the live art engine: DitherCanvas, engine (one loop), bayer, palette,
│     │  │                   cells, nightStage
│     │  │                   (the Library's measures), scenes/ (book, gem, crest,
│     │  │                   stars, sky, withoutGold), pageText (ink of drawn letters),
│     │  │                   convert + lightmap (poster covers), numeral (a
│     │  │                   chapter's lamp), wipe + threshold (page wipe maths)
│     │  ├─ ui/              PageShell (page width + padding), LogoMark, DitherButton + DitherIcon +
│     │  │                   buttons (door, gear, speech, screen, console), pointers (the app's own mouse),
│     │  │                   easedWheel (the eased mouse wheel)
│     │  └─ styles/          tokens.css, components.css (bc-*), app.css
│     └─ modules/<feature>/  one vertical slice per feature
│        ├─ api.ts           typed wrappers over backend/crates/blue-codex-app/src/commands/<feature>.rs
│        ├─ index.ts         public API: what other modules may import
│        ├─ widgets/         components of this feature (+ their tests)
│        └─ pages/           full screens; pages/index.ts exports them for routes
└─ static/                   favicon and other files served as-is
```

## Rules

1. **Routes stay thin.** A `+page.svelte` imports its page from
   `$lib/modules/<feature>/pages` and renders it. No logic, no styles. When a page
   needs a piece of another feature, the route puts them together: `games/[id]` hands
   Play's `PlayEntry` to the Library's `GamePage` as a snippet, and `/` hands `LibraryPage` `UpdateComet`, so neither module
   knows the other's screens.
2. **One feature, one folder.** Everything a feature needs (API wrappers,
   types, widgets, pages, tests) lives under `lib/modules/<feature>/`.
3. **Cross-module imports go through `index.ts`.** Inside a module, use
   relative imports (`../api`, `../widgets/X.svelte`). From another module,
   import only `$lib/modules/<other>` — never its `widgets/` or `pages/`.
   Example: Play uses `pickGameFolder` from `$lib/modules/library`.
4. **`index.ts` exports API and types, not pages.** Pages are mounted only by
   routes via `pages/index.ts`. This keeps modules from importing each other's
   screens and avoids import cycles.
5. **Dependency direction:** `routes → modules → shared`, `app → shared`.
   `shared/` never imports from `modules/` or `app/`. The dither engine is in
   `shared/` so any module can draw art; a feature's own scene (the Cast sky's
   layout in `widgets/sky.ts`) stays in the module and hands plain data to the
   shared `skyScene`.
6. **Talking to Rust:** every command goes through a typed wrapper in the
   module's `api.ts` (`invoke<T>('command_name', args)`). Field names stay
   snake_case, matching the Rust structs. Show errors with `errorText(e)` next
   to what they concern.
7. **Styling:** see `styling_guidelines.md`. Colours only as CSS variables.
8. **Tests sit beside the code** (`X.svelte` + `X.test.ts`). Mock
   `@tauri-apps/api/core` and `@tauri-apps/api/event`, then assert what the
   user sees.

## Commands (from `frontend/`, or prefix `-w frontend` from the root)

```
npm test          # vitest run (jsdom)
npm run check     # svelte-check
npm run dev       # Vite alone on :1420 (no Rust; use the root `npm run dev` for the app)
```

## App frame

Every route wraps its page in `shared/ui/PageShell` (max 1280 px,
side padding `--space-12`); pages themselves add no horizontal page padding. The
exceptions are a game's page, which uses `PageShell` itself around its text, so its
image can span the full width while the text lines up with the column, and the
Library, one full-window picture that places its own words (ADR-0042).
`PageShell` owns only width and padding. The page transition is not in it,
because it has to outlive the page being left (ADR-0024).

The window has no system frame (ADR-0025), so `+layout.svelte` is a column the
height of the window:

```mermaid
flowchart TB
  bar["app/TopBar — title bar, 44 px (--titlebar-h), drag region"]
  content[".content — flex: 1, overflow-y: auto; easeWheel attached on mount"]
  page["PageShell → the route's page"]
  bar --> content --> page
```

- **`app/TopBar`** is the title bar: `LogoMark size={44}` and "Blue Codex"
  (one link, to the Library), a spacer, the optional status, then
  `app/WindowControls` (Minimise, Maximise/Restore, Close through
  `getCurrentWindow()` from `@tauri-apps/api/window`; the middle label follows
  `isMaximized()` and is read again on every resize; outside Tauri the buttons
  do nothing). The bar and its spacer carry `data-tauri-drag-region`: dragging
  them moves the window, a double click maximises it. Put the attribute only
  on empty areas, never on a link or button. Tests that render the TopBar mock
  `@tauri-apps/api/window`.
- **`.content` is the only scroll area.** `html` and `body` never scroll
  (`app.css`), so `window.scrollY`, `window.scrollTo` and `scroll` listeners on
  `window` do nothing. Attach scroll listeners to, and scroll, the content box
  (the nearest scrolling ancestor of your element; `element.scrollIntoView()`
  still works). After each navigation the layout scrolls it to the top, since
  SvelteKit's own scroll reset only knows the window (back and forward do not
  restore the old position), and focuses it (`tabindex="-1"`, no focus ring,
  `preventScroll`), so PageDown, Space and the arrow keys scroll the page at
  start-up and after a title-bar link was clicked. Because the layout focuses
  `.content` in its `afterNavigate`, a page that wants to focus one of its own
  fields on arrival must do it after that (in its own `afterNavigate`, or
  after `await tick()`); focus set in `onMount` is taken back by the layout. A full-height layout measures from under the bar:
  `calc(100vh - var(--titlebar-h))`.
- **`shared/ui/easedWheel.ts`** (`easeWheel(el)`, returns a detach function)
  makes a mouse-wheel notch glide: it adds the notch (lines count 40 px) to a
  target clamped to the box, and each frame moves `scrollTop` 0.16 of the way
  there until it is within 0.5 px. It eases only a classic mouse notch
  (`isMouseNotch`): a line-mode wheel (`deltaMode` 1), or a pixel-mode one
  whose legacy `wheelDeltaY` is a nonzero multiple of 120; where
  `wheelDeltaY` is missing, a pixel delta of 50 or more. Everything else goes
  to the browser untouched: touchpads (Windows precision touchpads report
  other `wheelDeltaY` values, even on fast swipes) and hi-res wheels,
  Ctrl+wheel (zoom), sideways wheels, reduced motion, a wheel over an open
  modal `<dialog>` (the cover editor is one, and sits inside the content box
  in the DOM), and a wheel over an inner scroll box that can still scroll
  that way. When idle it re-reads `scrollTop`, so a scroll made by anything else
  is where the next notch starts, and a glide stops if the box moves under it.

The layout also calls `usePointers(document.documentElement)` once, for the app's own
mouse on every page (styling guidelines, "The mouse").

`+layout.svelte` also mounts
`app/ThresholdOverlay`, a canvas under the title bar that wipes between pages through the Bayer
pattern (`shared/dither/threshold.ts`, `coverAmount`) using SvelteKit's `onNavigate`.
Its cell count is rounded up (`cellLayout(..., 'cover')`), so the cells reach the right
and bottom edges and the overlay clips the overhang. It lives in the layout so it outlives the page being left; it does nothing with
reduced motion. The layout also calls `app/fileDrop.ts` (`guardFileDrops`): a file
dropped outside a drop box is cancelled at the window, so WebView2 does not open it
in place of the app (Tauri's own drop handling is off so drop boxes work; see
`modules/library.md`, cover editor).
