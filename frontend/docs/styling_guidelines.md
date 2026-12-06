# Styling guidelines

The Blue Codex look: night-blue grounds, lapis lines, gold accents, dithered
imagery (8×8 Bayer, three tones). Calm and bookish — never a terminal look.
For any image, follow [dithering_guidelines.md](dithering_guidelines.md).
The source of truth is the Design System artifact
(https://claude.ai/artifact/XW8RC3STFRQJ7encQgrvTT); the files below are its
copy in the app.

## Files (`src/lib/shared/styles/`)

| File | Holds |
|---|---|
| `tokens.css` | CSS variables: colours, spacing, radii, font stacks |
| `components.css` | Motion variables, `body`, and the shared `bc-*` classes |
| `app.css` | Font imports + the two files above; imported once by `+layout.svelte` |

## Rules

1. **Colours only as variables.** No hex, `rgb()` or named colours in
   components. Need a new colour? Add a token to `tokens.css` first.
2. **Reuse `bc-*` before writing CSS.** Buttons, tabs, labels, status dots,
   fields and line cards already exist. Add a new `bc-*` class only when two
   features need it; otherwise style inside the component's `<style>`.
3. **Spacing and radii from tokens:** `--space-*`, `--radius-*`.
4. **Fonts by role:**
   - `--font-display` (Cormorant Garamond): page titles, hero text.
   - `--font-ui` (Mona Sans, `font-stretch: 75%` for labels and buttons): UI.
   - `--font-read` (Literata): Vietnamese reading text.
   - `--font-code` (JetBrains Mono): file paths and URLs only.
5. **Motion:** `--dur-hover` (150 ms) with `--ease-out` for hovers,
   `--dur-reveal` (700 ms) with `--ease-reveal` for reveals.
6. **Contrast:** lines that carry meaning use `--line-strong` (3:1 or better).
   Focus is always visible: `outline: 2px solid var(--gold)`.

## Tokens at a glance

- **Grounds:** `--night-000/100/200/300`, `--field-700/500`
- **Lines:** `--line`, `--line-strong`
- **Text:** `--ink`, `--ink-muted`, `--ink-faint`, `--paper-white`
- **Accents:** `--lapis`, `--gold`, `--gold-bright`, `--gold-deep`, `--gold-wash`, `--on-gold`
- **States:** `--ok`, `--warn`

## Shared classes

`bc-label` (`--gold`), `bc-btn` (`--primary`, `--outline`, `--ghost`,
`--inverse`), `bc-tabs` + `bc-tab` (`aria-selected`), `bc-status`
(`data-state="ok|warn|off"`), `bc-field`, `bc-line` (`--quiet`), `bc-drop`,
`bc-feature`, `bc-faq`, `bc-reveal`.
