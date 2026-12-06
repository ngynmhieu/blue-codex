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
5. Fonts by role: display = Cormorant Garamond, UI = Mona Sans at
   `font-stretch: 75%` for labels and buttons, Vietnamese reading = Literata,
   paths/URLs only = JetBrains Mono. **Never** a terminal or monospace look.
6. Motion: 150 ms hovers (`--dur-hover`), 700 ms reveals (`--dur-reveal`).
   Visible gold focus outline on everything interactive.
7. Imagery: dithered (8×8 Bayer, three tones: deep blue, lapis, gold).
   Read `frontend/docs/dithering_guidelines.md` and use the generators in
   `tools/dither/` before drawing anything; never substitute photos,
   gradients or another dither.
8. Look at it: run `npm run dev` (or Vite alone with `npm run dev -w frontend`
   for pure UI) and take a screenshot before calling it done. Hieu cares a
   lot about design: show, don't describe.
