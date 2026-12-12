# ADR-0024: Live dither engine, one app frame, covers from uploaded posters

- **Status:** Accepted
- **Date:** 2026-12-12
- **Deciders:** Hieu (owner); Claude (builder's call, correctable)

## Context

Every screen had invented its own look: its own spacing, its own idea of a
card and its own use of gold. The dithered art was a handful of still PNGs
(`hero-codex.png`, `art-gem.png`) made ahead of time by Python scripts, so it
could not answer the user. Hieu wanted one style that every screen follows
and imagery that feels alive but stays calm and bookish. He also wanted each
game on the shelf to be recognisable by its own picture, made from the game's
poster.

Constraints: the dither rules of ADR-0012 stay (8x8 Bayer, three tones, hard
pixels, integer scaling); posters are copyrighted, so they must not be kept
or committed (ADR-0009); only the app writes data in the app data folder
(the AppData trap); about a dozen canvases on one screen must stay smooth.

## Decision

1. **A live Canvas 2D dither engine** in `frontend/src/lib/shared/dither/`.
   A scene is a function from a position (plus time and a pointer light) to a
   brightness. `DitherCanvas.svelte` turns it into the three tones through the
   Bayer matrix and draws it. One shared animation loop (`engine.ts`) serves
   every canvas at no more than 30 frames a second, skips off-screen canvases,
   draws once under `prefers-reduced-motion`, and idles (requests no frames)
   when no visible canvas needs a draw; a canvas wakes it on pointer, focus,
   visibility, resize and a new scene. The palette is read from the
   CSS tokens. The book and the gem moved in as scenes and the two PNGs were
   deleted.
   - A canvas with `lantern` counts as animated only while its light is still
     easing; a canvas with neither `lantern` nor `animated` is drawn once, and
     again on resize and whenever its scene changes.
2. **One app frame and four motions.** `TopBar` (brand, Library, Play, a
   status slot) and `PageShell` (page width and padding) give every screen the
   same frame. The four motions each have one job: Lantern (the light follows
   the pointer), Threshold (the Bayer wipe between pages), Gloss (the gold
   rule under the line that matters), Depth (far layers use bigger pixels).
   - The Threshold transition is a layout-level `ThresholdOverlay`, not part
     of `PageShell`: it has to outlive the page being left. `PageShell` only
     owns width and padding.
3. **One gold thing per screen.** Exempt: the brand diamond in the TopBar, and
   an uploaded cover (artwork Hieu chose, with gold as its brightest 5%).
   Card status labels are muted with a lapis diamond; the crest fallback (on
   the shelf and in the Brief header) and the hero's far star layer are drawn
   with `withoutGold`; on the Library the hero book is the gold thing; on the
   Brief the selected star is the gold thing, and keeps its gold even when Find
   dims it.
4. **Covers are stored as light maps, not as pictures.** The frontend converts
   a dropped poster (crop to 3:4, greyscale, unsharp mask, auto levels,
   contrast and brightness) into a 240x320 map of brightness bytes. Rust only
   validates and stores it: `cover.bin` (76,800 raw bytes) and `cover.json`
   (the settings) in the game folder, through `set_cover`, `get_cover` and
   `remove_cover`. The poster is never stored. The gold cut is applied when
   the cover is drawn, so the gold amount can change without the poster.
   - The cut is never below one step above black (nor at the map's darkest
     value), and ties at the cut are included: every value at or above it is
     gold. A flat image converts to a mid tone and gets no gold.
   - **Reversed (2026-12-12): no cap on gold.** The first version capped gold
     at about 1.5 times the gold share, stepping the cut up past a tied bin.
     On the FFT poster, whose top is one plateau at 255, the cap stripped all
     the gold; Hieu compared both and chose the uncapped variant. Cost: a
     poster with a large white background can turn that whole area gold; the
     Gold slider (or Brightness) is the way to lower it.
   - Raw bytes, not PNG: a browser canvas can only export colour PNGs, and the
     backend would then need an image decoder.
   - Each file is written to a temp file and renamed over the old one, so
     neither file is ever half-written. Two renames are not one operation: a
     crash between them can pair a new map with the old settings, or leave a
     map with no settings, which reads as no cover. Accepted: a cover is
     cheap to set again.
5. **Dropping files.** The Tauri window has `dragDropEnabled: false`, so the
   page receives HTML5 drops in the cover editor. `lib/app/fileDrop.ts` then
   cancels any file drop that is not on a drop box, so WebView2 never opens a
   file in place of the app.

## Alternatives considered

- **WebGL shader per canvas** — faster and could go full screen, but adds a
  GL layer, shader code and context limits (a dozen contexts is a lot). Not
  needed at these sizes (canvases of at most 240x320 cells).
- **Pre-rendered PNG or GIF frames** — no runtime cost, but no Lantern and no
  reaction to the user; this is what Hieu found unsatisfying.
- **Particle effects** (cells that scatter, or dust that gathers on scroll) —
  built as a mockup and **rejected by Hieu** ("so ugly"). It is now a
  don't in the dithering guide.
- **Convert the poster in Rust** (the `image` crate) — same result, but a new
  heavy dependency, and the live preview would still need the JavaScript
  version.
- **Store the dithered PNG** — simplest, but static (no Lantern), and the
  tones would need re-rendering if the tokens change.
- **Keep the original poster** — lets the editor reopen it, but stores
  copyrighted images in the app data. Changing a cover means choosing the
  poster again.
- **Threshold inside `PageShell`** — the component of the page being left is
  destroyed during the swap, so it cannot also run the uncover.

## Consequences

- A new screen is built from `PageShell`, the shared `bc-*` classes and the
  dither engine, without inventing anything. The guides say so.
- Imagery now costs CPU per cell, so scenes stay small and the loop idles when
  nothing moves (no frames are requested until a canvas wakes it). Reduced motion is honoured everywhere.
- The UI now writes to the app data folder for the first time (covers); the
  Brief itself is still written outside the app (ADR-0019).
- Covers survive a palette change, since only brightness is stored.
- Changing the tone map or the conversion changes how every stored cover looks
  (the settings and map are kept, the look is computed).
- We must keep the one-gold rule when adding screens, and keep
  `dragDropEnabled: false` paired with `fileDrop.ts`.
