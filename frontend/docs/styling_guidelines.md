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
   `--dur-reveal` (700 ms) with `--ease-reveal` for reveals. Beyond those,
   only the four motions below exist; do not add a fifth.
6. **Contrast:** lines that carry meaning use `--line-strong` (3:1 or better).
   Focus is always visible: `outline: 2px solid var(--gold)`.
7. **Surfaces:** flat night grounds and 1 px lapis lines. No gradients, glass
   or shadows inside the app. Dithered art and UI are never mixed: text is
   never dithered.
8. **One gold thing per screen** (see below).
9. **Every page sits in `PageShell`** and starts from the shared classes and
   the dither engine; a new screen should not need anything invented.

## One gold thing per screen

Gold marks the single thing the eye should land on: the hero book on the
Library, the selected star on the Brief, the current subtitle in Play (later).
Everything else stays night, lapis and ink. Exemptions: the brand diamond in
the TopBar and the brand mark (`LogoMark`), and an uploaded cover (artwork Hieu chose; gold is its brightest
part). So:

- On the Library the hero book (its gold gloss line and diamond) is the gold
  thing. The hero's far star layer is drawn with `withoutGold(stars)` (a
  twinkle peaks above 1), and a game without its own cover shows
  `withoutGold(crest)` on the shelf.
- Card status labels are muted ink with a lapis diamond, never gold.
- The fallback crest in the Brief header is drawn with `withoutGold(crest)`.
- Controls do not borrow gold: sliders use `accent-color: var(--lapis)`, and a
  dashed hint box that is not a drop target uses `bc-drop bc-drop--still` (no
  gold on hover; only a real drop box such as the cover editor's turns gold).
- On the Brief the selected star is the gold thing; it keeps its gold when
  Find dims it. The Cast panel's Gloss belongs to that same selection.
- The TopBar's active-tab underline and the gold focus outline are chrome and
  count as the system's own marks, not a screen's gold thing.

## The four motions

Each has one job. All of them stop under `prefers-reduced-motion` (art is
drawn once, the page swap is instant, the gloss appears whole).

| Motion | What it does | Where | Code |
|---|---|---|---|
| **Lantern** | The art's light follows the pointer (or keyboard focus on the link or button around the art) softly, then eases back to the centre and rests | Hero book, uploaded covers | `lantern` prop of `DitherCanvas` |
| **Threshold** | One page hands over to the next through the Bayer pattern: night cells cover the old page left to right (225 ms), then uncover the new one (225 ms) | Every route change; the only page transition | `app/ThresholdOverlay.svelte`, `shared/dither/threshold.ts` |
| **Gloss** | A dithered gold rule draws itself under the line that matters, from the centre out, in 900 ms | The selected character on the Brief; the current subtitle in Play | `shared/ui/Gloss.svelte` |
| **Depth** | Far layers dither with bigger pixels (cell 4) than near ones (cell 3) | Heroes, where a scene has a background and a subject | two stacked `DitherCanvas` boxes |

Slow twinkle (the stars) is the only other motion that runs without input.

## Shared building blocks

Code in `src/lib/shared/ui/` and `src/lib/app/`:

| Piece | Use |
|---|---|
| `PageShell` | Wraps every route's page: centred, max 1280 px (`wide`: 1440), side padding `--space-12`. Pages add no horizontal padding of their own. It does not run the page transition (the layout's `ThresholdOverlay` does, because it must outlive the page being left) |
| `Gloss` | The gold rule under the line that matters (`active` turns it on) |
| `LogoMark` | The brand mark: the dithered codex logo lit by the Lantern, `size` in CSS pixels (dithering guide, "The logo"). It replaces the gold ◆ as the brand mark; the TopBar still shows the ◆ until it switches to `LogoMark size={22}` |
| `TopBar` (`lib/app/`) | Brand diamond, Library and Play tabs, an optional status slot on the right (one `.bc-status`) |
| `DitherCanvas` (`shared/dither/`) | All live imagery; see the dithering guide |

## Tokens at a glance

- **Grounds:** `--night-000/100/200/300`, `--field-700/500`
- **Lines:** `--line`, `--line-strong`
- **Text:** `--ink`, `--ink-muted`, `--ink-faint`, `--paper-white`
- **Accents:** `--lapis`, `--gold`, `--gold-bright`, `--gold-deep`, `--gold-wash`, `--on-gold`
- **States:** `--ok`, `--warn`

## Shared classes

`bc-label` (lapis; `--gold` modifier), `bc-btn` (`--primary`, `--outline`, `--ghost`,
`--inverse`), `bc-tabs` + `bc-tab` (`aria-selected`), `bc-status`
(`data-state="ok|warn|off"`), `bc-field`, `bc-line` (`--quiet`), `bc-drop` (`--still`: no hover gold, for a hint that is not a drop target),
`bc-feature`, `bc-faq`, `bc-reveal`.
