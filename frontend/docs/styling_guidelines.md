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
9. **Every page sits in `PageShell`** (the Library places it itself, so its
   opening image can span the full width while its text and shelf keep the
   column) and starts from the shared classes and
   the dither engine; a new screen should not need anything invented.

## One gold thing per screen

Gold marks the single thing the eye should land on: the Vietnamese line
written on the Library's opening page, the selected star on the Brief, the current subtitle in Play (later).
Everything else stays night, lapis and ink. Exemptions: the brand mark (`LogoMark`) in
the title bar and elsewhere, and an uploaded cover (artwork Hieu chose; gold is its brightest
part). So:

- On the Library the gold thing is the Vietnamese line on the opening page
  (`codexPage`); its stars and paper stay below gold, the "Add a game" card
  (`pageCard`) has no gold, and a game without its own cover shows
  `withoutGold(crest)` on the shelf.
- Card status labels are muted ink with a lapis diamond, never gold.
- The fallback crest in the Brief header is drawn with `withoutGold(crest)`.
- Controls do not borrow gold: sliders use `accent-color: var(--lapis)`; only
  a real drop box (`bc-drop`, the cover editor's) turns gold on hover.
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
| `LogoMark` | The brand mark: the dithered codex logo lit by the Lantern, `size` in CSS pixels (dithering guide, "The logo"). It replaces the gold ◆ as the brand mark; the title bar shows it at `size={22}` |
| `TopBar` (`lib/app/`) | The app's own title bar (see "The title bar" below): logo, Library and Play tabs, an optional status slot (one `.bc-status`), the window buttons |
| `WindowControls` (`lib/app/`) | Minimise, Maximise/Restore and Close, inside the TopBar |
| `DitherCanvas` (`shared/dither/`) | All live imagery; see the dithering guide |

## The title bar

The window has no system frame (ADR-0025); `TopBar` is the title bar.

- **Same surface, no line.** 44 px high (`--titlebar-h`), background
  `--night-100`, exactly the page's surface, and no border or shadow under
  it: the bar and the page read as one object. Nothing scrolls under it (the
  layout's content box starts below it).
- **Left:** `LogoMark size={22}`, then "Blue Codex" in Cormorant Garamond
  600, 19 px; then the Library and Play links (UI font, 75 % width, 12 px,
  uppercase, `0.12em` tracking, `--ink-muted`; `--ink` on hover and when
  current). The current link has a 2 px gold underline 8 px above the bar's
  bottom edge, inset to the text.
- **Middle:** an empty spacer that, with the bar itself, is the drag region.
- **Right:** the optional status, then the window buttons: 46 px wide, the
  full bar height, 10 px line icons in `currentColor` (1 px stroke),
  `--ink-muted`. Hover: `--night-300` behind, `--ink` icon. **Close** hovers
  `--warn` with a `--night-000` icon, the only warm colour in the bar.
- Text in the bar cannot be selected (`user-select: none`).

## The scroll bar

One scroll bar everywhere, in `app.css` (the "5B" dithered bar): a 12 px
gutter on a transparent ground. The **track** is a 2 px dotted rail down its
middle in `--line-strong` (2 px on, 4 px off). The **thumb** fills the 12 px
gutter less a 2 px transparent border either side
(`background-clip: padding-box`), so what shows is an 8 px wide checker:
2 px `--lapis` cells and transparent ones, from a 4 px pattern tile. It turns solid
`--lapis` under the pointer and while dragged. Do not style scroll bars per
component. Mouse-wheel scrolling of the content box glides (`easedWheel`,
frontend guidelines, "App frame").

## Subtitles over the game

The one place where text lies on a moving picture (`play/widgets/Subtitles.svelte`).
Hieu chose this look; the game picture comes first.

- **Nothing behind the words:** no band, box, outline or dither. Only a soft,
  blurred shadow.
- **The shadow follows the scene.** `shadow.ts` measures the brightness behind the
  words when they appear and twice a second after that. On a dark scene the
  shadow is light, on a bright one strong. The letters never change colour.
- **Film placement:** centred at the bottom, two rows at most, 36 px on a picture of
  1920×1080. The whole layer is scaled with the picture, so full screen and display
  scaling need nothing more.
- **Text:** warm white Literata (`--subtitle-ink`), the speaker's name in gold
  Cormorant. An older line is dimmed (`--subtitle-old`).
- **English words are never covered.** `place.ts` moves the subtitle down when the
  English stands low. If there is no room, the older line goes first, then the
  letters shrink to 24 px at the least, then nothing is shown.
- **A mark** ("No translation yet") uses the UI font in `--subtitle-mark`, so it does not
  look like something a character said.

## Tokens at a glance

- **Grounds:** `--night-000/100/200/300`, `--field-700/500`
- **Lines:** `--line`, `--line-strong`
- **Text:** `--ink`, `--ink-muted`, `--ink-faint`, `--paper-white`
- **Over the game only:** `--subtitle-ink`, `--subtitle-old`, `--subtitle-mark`, `--subtitle-shadow`
- **Accents:** `--lapis`, `--gold`, `--gold-bright`, `--gold-deep`, `--gold-wash`, `--on-gold`
- **States:** `--ok`, `--warn`
- **Frame:** `--titlebar-h` (44 px, the title bar's height)

## Shared classes

`bc-label` (lapis; `--gold` modifier), `bc-btn` (`--primary`, `--outline`, `--ghost`,
`--inverse`), `bc-tabs` + `bc-tab` (`aria-selected`), `bc-status`
(`data-state="ok|warn|off"`), `bc-field`, `bc-line` (`--quiet`), `bc-drop` (a drop box: dashed, gold on hover or `data-over="true"`),
`bc-feature`, `bc-faq`, `bc-reveal`.
