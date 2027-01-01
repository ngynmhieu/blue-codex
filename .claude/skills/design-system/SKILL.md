---
name: design-system
description: Use when building or restyling any Blue Codex screen or component — layout, colours, fonts, buttons, motion, dithered imagery — so it matches the night-blue and gold design system.
---

# Blue Codex design system

1. Read `frontend/docs/styling_guidelines.md`. Tokens live in
   `frontend/src/lib/shared/styles/tokens.css`; shared classes (`bc-*`) in
   `components.css`.
2. Check the screens canvas for the board you are building
   (https://claude.ai/artifact/HWL9wkXJk7bvYvjjM2u6UT, boards S1–S5) and the
   Design System artifact (https://claude.ai/artifact/XW8RC3STFRQJ7encQgrvTT)
   with the artifact `read_file` / `list_files` tools.
3. Build with existing `bc-*` classes first; component `<style>` only for
   layout specific to that component.
4. Colours only through `var(--token)`. A missing colour is a new token in
   `tokens.css`, never a literal in a component.
5. One font in three sizes (ADR-0031): Cormorant Garamond for everything, 72 / 40 /
   22 px (`--text-title`, `--text-head`, `--text`). Never add a font or a size; use
   colour and weight. Only the subtitles over the game have their own size (42 px, ADR-0039).
   **Never** a terminal or monospace look, no small capitals.
6. Motion: 150 ms hovers (`--dur-hover`), 700 ms reveals (`--dur-reveal`),
   plus only the five named motions: Lantern (`lantern` on `DitherCanvas`),
   Threshold (the layout's `ThresholdOverlay`, never per page), Lamp
   (`ChapterMark`, light rising in a big numeral), Travel (the line
   under the tabs, the diamond in Play's lists) and Depth (far layer cell 4, near layer cell 3).
   Never particle effects. Visible gold focus outline on everything
   interactive. Respect `prefers-reduced-motion`. The mouse is the app's own
   (`shared/ui/pointers.ts`): write `cursor: var(--pointer-hand, pointer)` (or `-sword`
   for the one main action, `-quill` for adding, `-beam` for text, `-arrow`), never a
   system cursor but `none` and `progress`; a test checks it.
7. Frame: every page sits in `shared/ui/PageShell` (a game's page places its own, so
   its image spans the full width; the Library is one full-window picture without it,
   ADR-0042); the TopBar is in the layout. **One gold thing per screen**
   (exempt: the brand diamond, the picked tab's line and focus outline,
   and an uploaded cover; on the Library Open (and the update's comet while there
   is one), the line under the chosen cover and the cover's own gold; on a
   game's page Play, the selected star, the opened chapters); status labels stay
   muted, art that must not compete goes through `withoutGold`.
   The window has no system frame: the TopBar is the app's own 44 px title bar
   (`--titlebar-h`, same surface as the page, no line, drag region, `WindowControls`
   for the window buttons, ADR-0025). Only the layout's `.content` box scrolls, with
   the one dithered scroll bar from `app.css` (never style scroll bars per component)
   and the eased wheel; full-height layouts use `100vh - var(--titlebar-h)`.
   The brand mark is `shared/ui/LogoMark` (the dithered codex logo), not a ◆.
8. Imagery: dithered (8×8 Bayer, three tones: deep blue, lapis, gold), drawn
   live with `DitherCanvas` and a scene from `shared/dither/scenes`, not
   shipped as a PNG. Read `frontend/docs/dithering_guidelines.md` (the engine,
   the scene contract) and the generators in `tools/dither/` before drawing
   anything; never substitute photos, gradients or another dither.
9. Look at it: run `npm run dev` (or Vite alone with `npm run dev -w frontend`
   for pure UI) and take a screenshot before calling it done. Hieu cares a
   lot about design: show, don't describe.
