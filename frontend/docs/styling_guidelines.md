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
| `tokens.css` | CSS variables: colours, spacing, radii, the font and its three sizes |
| `components.css` | Motion variables, `body`, and the shared `bc-*` classes |
| `app.css` | Font imports + the two files above; imported once by `+layout.svelte` |

## Rules

1. **Colours only as variables.** No hex, `rgb()` or named colours in
   components. Need a new colour? Add a token to `tokens.css` first.
2. **Reuse `bc-*` before writing CSS.** Buttons, tabs, labels, status dots,
   fields and line cards already exist. Add a new `bc-*` class only when two
   features need it; otherwise style inside the component's `<style>`.
   Never use `<select>`: Windows draws its menu.
3. **Spacing and radii from tokens:** `--space-*`, `--radius-*`.
4. **One font, three sizes** ([ADR-0031](../../docs/adr/0031-one-typeface-three-sizes.md)).
   Cormorant Garamond (`--font`) for everything, Vietnamese included.
   `--text-title` (72 px) for a page's title, `--text-head` (40 px, what `h1`-`h3` get by
   themselves), `--text` (22 px, what everything else inherits). Do not set another
   font or size in a component; use colour and weight (400 for the two large sizes, 500
   for text, 600 for a name or a main button). No capitals, no letter spacing.
   Only the subtitles over the game differ (below).
5. **Motion:** `--dur-hover` (150 ms) with `--ease-out` for hovers,
   `--dur-reveal` (700 ms) with `--ease-reveal` for reveals. Beyond those,
   only the five motions below exist.
   Nothing on the page may be there only for decoration: a line, a band or a dot
   has to mean something.
6. **Contrast:** lines that carry meaning use `--line-strong` (3:1 or better).
   Focus is always visible: `outline: 2px solid var(--gold)`.
7. **Surfaces:** flat night grounds and 1 px lapis lines. No gradients, glass
   or shadows inside the app. Dithered art and UI are never mixed: text is
   never dithered.
8. **One gold thing per screen** (see below).
9. **Every page sits in `PageShell`** (a game's page places it itself, so its image
   can span the full width while the text keeps the column; the Library is one
   full-window picture without it) and starts from the shared classes and
   the dither engine; a new screen should not need anything invented.

## One gold thing per screen

Gold marks the single thing the eye should land on: Open on the Library,
the speaker's name in Play. A game's page has
one in each view: **Play** at the top, the selected star among the People, the lit
numerals of the chapters you opened.
Everything else stays night, lapis and ink. Exemptions: the brand mark (`LogoMark`) in
the title bar and elsewhere, and an uploaded cover (artwork Hieu chose; gold is its brightest
part). So:

- On the Library the gold is **Open**; the **comet** while there is a newer version (its
  Update is gold text); the line under the chosen small cover; and the chosen game's own
  cover, which is artwork. The small covers and the crest of a game without a cover are
  drawn without gold.
- The fallback crest across a game's page is drawn without gold too.
- Controls do not borrow gold: sliders use `accent-color: var(--lapis)`; only
  a real drop box (`bc-drop`, the cover editor's) turns gold on hover.
- The selected star keeps its gold when Find dims it.
- Links and quiet actions (`bc-link`) are lapis, never gold.
- The gold line under the picked tab and the gold focus outline are chrome and
  count as the system's own marks, not a screen's gold thing.

## The five motions

Each has one job. All of them stop under `prefers-reduced-motion` (art is
drawn once, the page swap is instant, a lamp is lit or dark at once).

| Motion | What it does | Where | Code |
|---|---|---|---|
| **Lantern** | The art's light follows the pointer (or keyboard focus on the link or button around the art) softly, then eases back to the centre and rests | The logo, the wide cover on a game's page, the setup window | `lantern` prop of `DitherCanvas` |
| **Threshold** | One page hands over to the next through the Bayer pattern: night cells cover the old page left to right (225 ms), then uncover the new one (225 ms). Between tabs the same, below the tabs only, faster (170 ms each) and in the direction of travel. The panels beside the game in Play are uncovered the same way (460 ms) | Every route change; the tabs on a game's page; the panels beside the game in Play | `app/ThresholdOverlay.svelte`, `library/widgets/TabWipe.svelte`, `shared/dither/wipe.ts` |
| **Lamp** | Gold light rises from the foot of a big dithered numeral: half way when you point at its row, all the way when it is open; it sinks when it goes dark (700 ms) | The chapters on a game's page | `modules/library/widgets/ChapterMark.svelte`, `shared/dither/numeral.ts` |
| **Travel** | The gold line under the tabs slides to the picked one, its front edge ahead of its back edge (260 and 460 ms); a gold diamond slides to the picked name (380 ms) | The tabs on a game's page; the lists in Play's settings | `modules/library/pages/GamePage.svelte`, `modules/play/widgets/PickList.svelte` |
| **Depth** | Far layers dither with bigger pixels (cell 4) than near ones (cell 3) | Heroes, where a scene has a background and a subject | two stacked `DitherCanvas` boxes |

A few other motions run without input: the slow twinkle of the stars; on the Library a gloss that
crosses the picture every 14 s and the 0.7 s change from one cover to the next; the wave in the
comet's tail ([Update](modules/update.md)); and the shine across the mouse pointer.

The dithered buttons act out what they do (the door opens, the gear turns, the bubble fills with text, the screen
grows, Play's console clicks together) and light up gold in about 0.4 s; at once under reduced motion.

## Shared building blocks

Code in `src/lib/shared/ui/` and `src/lib/app/`:

| Piece | Use |
|---|---|
| `PageShell` | Wraps every route's page: centred, max 1280 px, side padding `--space-12`. Pages add no horizontal padding of their own. It does not run the page transition (the layout's `ThresholdOverlay` does, because it must outlive the page being left) |
| `LogoMark` | The brand mark: the dithered codex logo lit by the Lantern, `size` in CSS pixels (dithering guide, "The logo"). It replaces the gold ◆ as the brand mark; the title bar shows it at `size={22}`, where the book is as high as the letters |
| `usePointers` (`ui/pointers.ts`) | The app's own mouse, see "The mouse" |
| `DitherButton`, `DitherIcon` + `buttons.ts` | A button or link that is a small dithered picture acting out what it does: `door`, `gear`, `screen(full)`; `word` shows its label. `DitherIcon` is the picture alone, for a button of another shape: `console`, the gold object beside the word Play (cells of 4 px, no plate, no dark edge) |
| `TopBar` (`lib/app/`) | The app's own title bar (see "The title bar" below): the brand (a link to the Library), an optional status slot (one `.bc-status`), the window buttons |
| `WindowControls` (`lib/app/`) | Minimise, Maximise/Restore and Close, inside the TopBar |
| `DitherCanvas` (`shared/dither/`) | All live imagery; see the dithering guide |

## The title bar

The window has no system frame (ADR-0025); `TopBar` is the title bar.

- **Same surface, no line.** 44 px high (`--titlebar-h`), background
  `--night-100`, exactly the page's surface, and no border or shadow under
  it: the bar and the page read as one object. Nothing scrolls under it (the
  layout's content box starts below it).
- **Left:** the brand: `LogoMark size={22}` (the book is as high as the letters; pulled 3 px left, 8 px before the name) and "Blue Codex" (weight 600). It is a link to
  the Library. There are no section links: the Library is the only section, and you play
  from a game's page (ADR-0030).
- **Middle:** an empty spacer that, with the bar itself, is the drag region.
- **Right:** the optional status, then the window buttons: 46 px wide, the
  full bar height, 10 px line icons in `currentColor` (1 px stroke),
  `--ink-muted`. Hover: `--night-300` behind, `--ink` icon. **Close** hovers
  `--warn` with a `--night-000` icon, the only warm colour in the bar.
- Text in the bar cannot be selected (`user-select: none`).

## The mouse

The pointers are drawn in the same dots as the art. `usePointers` (called once by the layout,
so the setup window has them too) draws them from the tokens into five custom properties,
`--pointer-arrow`, `-sword`, `-hand`, `-quill` and `-beam`, used as
`cursor: var(--pointer-hand, pointer)`.

| Pointer | Where |
|---|---|
| arrow | everywhere else, disabled buttons, the window buttons (`html` in `app.css`) |
| sword | the one main action: Open, Play on a game's page, the comet, Update |
| hand | every other button, link, tab, cover, star, list row, slider, and pictures that can be dragged |
| quill | **+** (Add a game); the game in Play, where you can drag over text |
| beam | text fields |

The only system cursors left are `none` over a resting game in Play and `progress` while a game
is added; `shared/styles/cursors.test.ts` fails on any other. A shine runs across a pointer every
3.6 s (not under reduced motion, not while the window is hidden); it is pressed down while a
button is held. Near the right and bottom edges, within 18 px of the left and 5 px of the top,
the pointer is drawn at 32 px, because browsers swap a larger one for the system's there.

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

## The dithered buttons, and Play's panels

- **A button is one solid object**, 22×20 cells of 3 px in the three tones, with a dark
  edge instead of a box behind it: a door, a gear, a speech bubble, a plain screen (`shared/ui/buttons.ts`).
  Hieu turned down pictures made of many small parts, and a knob that looked like a clock.
- **The door is the way back**, at the same place on both screens: from Play to the game's
  page, from there to the Library.
- **The word shows only when pointed at**, in the 22 px serif with a dark shadow, because
  the game comes first. The door says "Leave" on both screens (Hieu).
- **A panel stands beside the game, never over it** (the settings, what the app reads), on `--night-100`: a 40 px title,
  lapis labels, faint names of which the picked one is `--ink` with a gold diamond.
  No boxes, no `<select>`.
- **What the app reads** has its own button and panel (Hieu: it is not a setting). The speaker is
  lapis, the English `--ink-muted`, its Vietnamese `--ink`, a reason faint italics. No colours
  for good and bad.
- **The volume bar** is a lapis checker up to an ink thumb, then a dotted rail.

## Subtitles over the game

The one place where text lies on a moving picture (`play/widgets/Subtitles.svelte`).
Hieu chose this look; the game picture comes first.

- **Nothing behind the words:** no band, box, outline or dither. Only a soft,
  blurred shadow.
- **The shadow follows the scene.** `shadow.ts` measures the brightness behind the
  words when they appear and twice a second after that. On a dark scene the
  shadow is light, on a bright one strong. The letters never change colour.
- **Film placement:** centred at the bottom, two rows at most, 42 px on a picture of
  1920×1080. The whole layer is scaled with the picture, so full screen and display
  scaling need nothing more.
- **Text:** Cormorant Garamond 700, the words warm white (`--subtitle-ink`), the speaker's
  name gold (`--gold-bright`), both the same size ([ADR-0039](../../docs/adr/0039-subtitles-use-the-apps-font.md)). Narration has no name. Two bubbles open at once give two lines in
  the same colours: both belong to what is on the screen.
- **English words are never covered.** `place.ts` moves the subtitle down when the
  English stands low. If there is no room, the older line goes first, then the
  letters shrink to 28 px at the least, then nothing is shown.
- **A mark** ("No translation yet") uses Mona Sans in `--subtitle-mark`, so it does not
  look like something a character said.

## A translated area of the game

When the player drags over text in Play (`play/widgets/Lens.svelte`):

- The area stays as it is, and looks torn out of the dark: a small rough edge (about 9 px to
  each side) in square cells of 2 px, with no line, colour or light around it. The rest of the held picture goes dark (`--lens-dark`), so the area is the one bright thing. Only when
  the words must stand on the area itself does it go dark too.
- While the answer is made the edge moves slowly, like burning paper; with reduced motion it
  stands still. Hieu turned down gold dots, a soft glow, a border of stars and a light passing over.
- The Vietnamese looks like a subtitle, with the shadow at full strength, but as large as the
  game's own text and in its colour (`play/colour.ts`, never a fixed value). Where that colour is too dark
  to keep, it is the subtitles' ink, and gold (`--gold-bright`) for the name over a description. The app's own sentences use `--subtitle-mark`, weight 500.
- The mouse over the game is the quill.

## Tokens at a glance

- **Grounds:** `--night-000/100/200/300`, `--field-700/500`
- **Lines:** `--line`, `--line-strong`
- **Text:** `--ink`, `--ink-muted`, `--ink-faint`, `--paper-white`
- **Over the game only:** `--subtitle-ink`, `--subtitle-mark`, `--subtitle-shadow`, `--lens-dark`
- **Accents:** `--lapis`, `--gold`, `--gold-bright`, `--gold-deep`, `--gold-wash`, `--on-gold`
- **States:** `--ok`, `--warn`
- **Frame:** `--titlebar-h` (44 px, the title bar's height)

## Shared classes

`bc-label` (lapis), `bc-btn` (`--primary`, `--outline`), `bc-link` (a quiet action
among text: lapis, no box), `bc-tabs` + `bc-tab` (`aria-selected`; a `<span>` inside is
its count; the page draws the moving line), `bc-status` (`data-state="ok|warn|off"`), `bc-drop` (a drop box: dashed, gold on hover or `data-over="true"`).
