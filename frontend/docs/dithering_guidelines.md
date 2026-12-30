# Blue Codex · Dithering style guide

Dithered imagery is the signature look of Blue Codex, and Hieu explicitly loves it. Every picture in the app (hero, feature art, empty states, game covers we draw ourselves) follows this guide. Do not substitute photos, gradients, 3D renders, AI-generated illustrations, or a different dither (Floyd–Steinberg, halftone dots, noise) without asking Hieu. In the app the art is **live**: drawn on a canvas by the engine in section 5 (ADR-0024), not shipped as PNG files.

Generators and reference images live at the repo root in `tools/dither/` (outside `frontend/`, because they are design tools, not app code). Reference images: `tools/dither/examples/`. Look at `hero-codex.png` and the `art-*.png` files before making anything new.

## 1. The look in one paragraph

A small, simple scene (an open book, a gem, stacked pages, a constellation) is drawn as a **brightness map** and then reduced to **exactly three flat colours** using an **8×8 ordered Bayer matrix**. The result is a crisp, regular crosshatch texture, like an old screen print. It is shown **enlarged with hard pixel edges**, never smoothed. Gold is reserved for the brightest, most meaningful parts (the "glossed" line, the brand diamond, a star). Most of the image is deep blue and lapis.

## 2. The rules

| Rule | Value |
|---|---|
| Matrix | 8×8 Bayer, threshold `t = (m + 0.5) / 64` |
| Tones | exactly 3, dark → mid → bright |
| Dark tone | `--field-700` `#121c66` for small art and cards; `--night-100` `#0e1530` for the hero, so it melts into the page background |
| Mid tone | `--lapis` `#7f8fd6` |
| Bright tone | `--gold` `#d9ae55` |
| Mapping | brightness `L` in 0..1. If `L < 0.5`: dark vs mid by `2L > t`. Else: mid vs gold by `2(L − 0.5) > t` |
| Pixel size | render small (120–160 px for cards, 720×480 for the hero) and upscale ×2 or more |
| Display | `image-rendering: pixelated` on `<img>` and `<canvas>`; never let the browser blur it |
| Colours | read from the CSS variables (tokens). Never hard-code new hex values or add a fourth tone |

The core, in Python (numpy) and JS:

```python
def bayer(n=8):
    m = np.array([[0, 2], [3, 1]])
    while m.shape[0] < n:
        m = np.block([[4*m, 4*m + 2], [4*m + 3, 4*m + 1]])
    return (m + 0.5) / m.size

B = np.tile(bayer(), (H//8 + 1, W//8 + 1))[:H, :W]
L = np.clip(L, 0, 1)
idx = np.where(L < 0.5, (L*2 > B).astype(int), 1 + ((L - 0.5)*2 > B).astype(int))
rgb = np.array([DARK, LAPIS, GOLD])[idx]
```

```js
const t = (B[y % 8][x % 8] + 0.5) / 64;
const c = L < 0.5 ? pal[L * 2 > t ? 1 : 0] : pal[(L - 0.5) * 2 > t ? 2 : 1];
```

## 3. How to compose a scene

The craft is in the brightness map, not the dither. Steps:

1. **Background:** dark (`L` ≈ 0.08–0.2), with a soft radial glow (Gaussian, peak ≈ 0.25–0.35) behind the subject. Optionally add thin light rays fanning up (the hero has 46).
2. **Subject:** simple flat shapes at mid brightness (0.5–0.75), so they read as lapis crosshatch. Shade with one light direction (upper left) to suggest form.
3. **Detail:** text lines on pages drawn darker (≈ 0.25 or value × 0.42) so they appear as rows of dark texture.
4. **Accent:** push exactly one meaningful element above 1.0 (clipped to solid gold): the glossed line, a diamond, a star. One focal point per image.
5. **Keep it sparse.** Large calm areas let the pattern breathe. If it looks noisy, simplify the shapes; do not add tones.

Recurring motifs: the open codex, the closed codex of the logo ("The logo" in section 5), the brand diamond (a rhombus with short cross-ticks), stacked pages, a constellation (characters and their relationships), and a gold underlined line (the gloss).

## 4. The tools

All in `tools/dither/`. Run them with any Python that has numpy (no PIL needed; they write PNGs directly).

| File | Makes |
|---|---|
| `codex_hero.py OUT_DIR` | `hero-codex.png` (dithered, 1440×960) and `hero-gray.png` (the brightness map, useful for tuning). A numpy-projected 3D open book with arched pages, gutter shadow, text lines, one gold glossed line, the diamond and rays |
| `small_art.py OUT_DIR` | `art-read`, `art-remember`, `art-gloss`, `art-moon`, `art-gem` (160–200 px, field-700 ground) |
| `live-dither-featurecard.html` | The FeatureCard component: the same three scenes drawn live on a 120×120 `<canvas>` in the browser, reading the palette from CSS variables. This is the pattern to port into Svelte (`<canvas data-scene>` + an `onMount` that fills `ImageData`). It needs `frontend/src/lib/shared/styles/tokens.css` loaded, otherwise the colours fall back to black |

To make a new picture: copy `small_art.py`, add a function that returns a brightness array `L` in a 0..1 grid (`x`, `y` from `grid(W, H)`), and pass it to `dither()`. Check `hero-gray.png`-style output first if the result looks muddy.

## 5. In the app (Svelte)

### The engine

Static art is no longer shipped as PNG: every picture in the app is a **scene**
drawn live by `DitherCanvas`. This replaces the earlier "ship the PNG" rule.

```mermaid
flowchart LR
  subgraph dither["shared/dither"]
    P[palette.ts<br/>reads CSS tokens] --> D[DitherCanvas.svelte<br/>fills ImageData, one pixel per cell]
    S[scenes/*.ts and<br/>lightmap.ts: Scene] --> D
    PT[pageText.ts<br/>page writing masks] --> S
    B[bayer.ts<br/>8x8 matrix, tone] --> D
    C[cells.ts<br/>whole device px per cell] --> D
    E[engine.ts<br/>one loop, 30 fps,<br/>skips off screen, idles when<br/>nothing needs a draw,<br/>still when reduced motion] <--> D
  end
  D --> LIB[Library: codexPage hero,<br/>pageCard, CoverCard]
  D --> BRIEF[A game's page: WideCover,<br/>CastSky, ChapterMark]
  T[threshold.ts<br/>coverAmount] --> WI[wipe.ts<br/>covers and uncovers a canvas] --> TO[app/ThresholdOverlay.svelte<br/>in the layout] --> ALL[every route change]
  WI --> TW[library/TabWipe.svelte] --> TABS[a game's tabs]
```

**The scene contract.** A `Scene` is a function
`(x, y, t, light, aspect) => L`:

- `x`, `y` in 0..1 across and down the canvas (the centre of a cell);
- `t` the time in seconds (only twinkling scenes use it);
- `light` the eased pointer light `{ x, y, on }`, which only a `lantern` canvas
  moves; a scene may brighten near it and must never push the gold area;
- `aspect` is width over height, so a circle stays round;
- it returns brightness `L`: 0..0.5 dark to lapis, 0.5..1 lapis to gold,
  above 1 clips to gold, **below 0 means transparent** (the box shows through).

A scene must be pure and cheap (it runs once per cell per frame). Put shared
maths in `scenes/math.ts`, export the scene from `scenes/index.ts`, and add a
test for anything with logic.

**Keep the night ground black.** `tone` lights a lapis cell wherever
`2L > t`, and the lowest threshold is 0.5/64, so *any* L above about 0.004
lights cells in the regular Bayer lattice; a soft base glow over the whole
canvas reads as a dot grid, not as a sky. The open sky in `stars` and
`skyScene` is therefore 0. `stars` alone has a faint horizon band along the bottom
fifth; `skyScene` has none, because on a page a band looks like a line that means something (`horizon(y) = 0.12·smooth(0.8, 1, y)` in `scenes/math.ts`). Stars stay
small dots, a halo is a small soft ring (in the Cast sky: 0.12 with
σ² = 0.0008) and lines are thin (solid to 0.0015, gone by 0.004). Time-driven
detail in a canvas that is not `animated` freezes at a random moment, so
draw it complete at rest: the Library's gold Vietnamese line (`codexPage`) is
complete unless the lantern is on, and then writes itself again and again.

**When a canvas redraws:** the engine redraws a canvas every frame only while
it is `animated`. A `lantern` canvas counts as animated only while its light is
still easing (the pointer moved or left, or focus came or went); once it
settles, the loop stops drawing it. When the light goes off it also drifts
back to the centre. Focus is watched on the nearest link, button or
`[tabindex]` around the canvas (the card link, for a cover), else its parent.
A `tabindex="-1"` box does not count: the app's scroll area is one, and it is
focused from code after every navigation, which would leave the Library
hero's Lantern on (and its gold line rewriting itself) with no pointer near.
A canvas with neither flag is drawn once, again when its box is resized, and
again whenever its `scene` prop changes (so a new selection shows even under
reduced motion). `cellPx`, `lantern` and `ground` are read when the canvas
mounts, so key the canvas on the scene when they must change. The palette is
read from the tokens at mount and at each resize, not every frame.

**When the loop runs:** after each frame the engine checks whether any
visible canvas still needs a draw (not yet drawn, or animated without reduced
motion). If none does, it requests no more frames and the loop **idles**.
`wake()` (exported from `engine.ts`) starts it again; DitherCanvas calls it on
a pointer move or leave, focus in or out, a visibility change, a resize and a
new scene. So a screen with only still art, or a settled lantern, costs
nothing between events.

```mermaid
stateDiagram-v2
  [*] --> Running: register()
  Running --> Running: a visible canvas needs a draw
  Running --> Idle: nothing visible needs a draw
  Idle --> Running: wake() — pointer, focus, visible,<br/>resize, new scene
  Running --> [*]: last canvas unregistered
```

A drawable may also be `fast` (a page that turns: drawn as often as the screen shows a picture, up to
120 times a second) or `dirty` (draw it once more, also under reduced motion).

**When not `DitherCanvas`: a large picture that moves.** The Library's book ([ADR-0042](../../docs/adr/0042-the-library-is-a-drawn-book.md))
covers the window and its pages bend, which is far too much for the processor. It is drawn by the
graphics card with WebGL2: `gl.ts` starts it, makes pictures and counts their memory; the shaders are
in `modules/library/book/shaders.ts`. They work with brightness and dither once at the end, with the
same pattern, colours and cells as everything else. There is one such canvas in the app. Do not add
another; small art stays on `DitherCanvas`.

- **Live art** (hero, cards, anything themed): `DitherCanvas.svelte` in `frontend/src/lib/shared/dither/`. It takes a `scene` (a function `(x, y, t, light, aspect) => L`, in `scenes/`: `book`, `bookCutout`, `gem`, `crest`, `stars`, `pageCard` (the "Add a game" card), the factory `codexPage(text, half)` for the Library's opening image (both in "Page scenes" below), the factory `codexLogo(parts)` for the brand mark ("The logo" below) and the factory `skyScene(points, links, selected, matches)` for the Cast sky; `withoutGold(scene)` wraps any scene so it never reaches the gold tone, for art that must not compete with a screen's one gold thing), a `ground` (`'night'` or `'field'`, the dark tone), `cellPx` (1 to 4 device pixels per cell: 3 or 4 for art, 1 or 2 for the small logo), and optional `lantern` (the pointer or focus moves a soft light the scene can use), `animated` and `label` (adds `role="img"`; without it the canvas is `aria-hidden`). It fills its parent, so put it in a `position: relative; overflow: hidden` box whose background is the dark tone. A scene value below 0 is transparent.
- **How it draws:** `cells.ts` picks a whole number of cells per device pixel, so there is no moiré at 125 % or 150 % scaling; `engine.ts` is the one shared `requestAnimationFrame` loop (30 fps cap, skips off-screen canvases, draws once under `prefers-reduced-motion`, idles when nothing needs a draw); the palette is read from the tokens by `palette.ts`. When a canvas redraws is in "The engine" above.
- **Covers from posters:** `convert.ts` and `lightmap.ts` turn a game poster into a cover (see the next section); `lightMapScene(map, gold)` is the Scene a stored cover is drawn with, and `wideCover(map, gold)(top)` draws a band of it across a whole window: smoothed, because it is much enlarged, and fading into the night at its foot (`intoNight`).
- **Big marks:** `numeral.ts` draws a chapter's Roman numeral (or a diamond) as a lamp. `letters(text)` draws the glyphs once and says which cells are inside; `lamp(shape, level)` gives them dim lapis (L about 0.2) or, from the foot up to `level`, gold (L about 0.9, with a soft edge). Cells outside the letters stay 0, so nothing around the mark ever lights.
- The PNGs `hero-codex.png` and `art-gem.png` are no longer shipped in `static/art/`; the live scenes `book` and `gem` replaced them. The generators in `tools/dither/` remain the reference for new scenes.
- Art panels use `--radius-sm` and the dark tone as their background, so edges never flash white while loading.

### Page scenes

Two scenes draw paper. Both keep the paper itself at or below 0.49, so it
never turns gold on its own (any L above 0.5 can light a gold cell at the
lowest Bayer threshold).

**`pageCard`** (`scenes/pageCard.ts`): the "Add a game" card. One upright
blank page fills a cover-sized card: the bound edge on the left (a soft
shadow), the stacked page edges on the right (alternating light and dark
rows), and the bottom-right corner folded over (the corner beyond the fold
is cut away to the dark, a thin dark fold line, and the back of the flap
darker towards the fold). Around the page the card is plain dark (L 0; a
faint shelf there read as a row of dots). A bold + sits in its centre as ink (L 0), four
cells thick and 14 cells to each arm on the reference card of 90×120 cells.
The geometry is laid out in those reference cells, so it scales with the
box; the + is measured with the aspect, so it stays square.
- **Gold:** none, anywhere (the test sweeps the whole card with the light
  off and on).
- **Motion:** only the Lantern. The page brightens a little near the light
  (still capped at 0.49) and the + arms grow by two cells as `light.on`
  rises. Nothing moves at rest.

**`codexPage(text, half)`** (`scenes/codexPage.ts`): the Library's opening image,
"Real words". A huge open book seen up close: centred, `half` of the canvas
width to each side of the gutter (`u = (x − 0.5) / half`, so u = ±1 lands
exactly at x = 0.5 ± half), its pages rising from below the canvas (page
origin at y 1.1, height scale 1), so they run off the bottom. LibraryPage
passes the content column's half-width (the PageShell column the shelf sits
in, divided by twice the canvas width), so the book's outer page edges line
up with the shelf's edges at every window width, and the sky and stars still
fill the whole hero. Only the width follows `half`: the vertical shape (the
curves, the origin, the fade) is in heights and does not change. The glow
under the book is scaled by the same width (`0.28 / half` across). Top and bottom page
edges curve as in the old hero book; the gutter is a soft shadow, the left
page a little darker. The pages fade into the shelf over the last 7 % of
the height (`L *= 1 − 0.85·smooth(0.93, 1, y)`), so there is no hard cut and
the lower rows of writing stay on full-strength paper.
`pageTop(k)` gives the pages' top edge (0 at the gutter, 1 at the outer edge), for what lies on
the book: the update's ribbon (`modules/update/widgets/ribbon.ts`, see
[Update](modules/update.md)).
Above the book: 60 faint, small round stars in the top half of the sky (the
left half dimmer, peak 0.44, so never gold) and a faint glow over the
gutter. The shared `stars` scene is not reused: it assumes a 4:3 box and
smears into blobs on this wide canvas.
- **Cost:** the hero is animated and full width, so the scene is kept cheap
  per cell: the stars are skipped below y 0.53 and for any star more than
  0.02 away in y or 0.03 (aspect-corrected) in x (its light there is below
  the lowest Bayer threshold, so the dithered picture is the same), each
  star's twinkle is worked out once per frame, and the page point comes back
  in module variables rather than a new object per cell. On a 1493×256 cell
  grid one frame went from about 1 s to about 37 ms in Node. The hero draws
  it at `cellPx` 2: for a 1493×440 CSS px hero the scene alone costs about
  21 ms a frame in Node at 100 % scaling (746×220 cells; 10 ms at cellPx 3)
  and about 60 ms at 175 % (1306×385 cells).
- **Writing:** `text` is a `PageText` (next section). Ink darkens the paper
  by `1 − 0.82·ink`.
- **Gold:** wherever the gold mask is above 0.45 and
  `u < from + (to − from)·write`, L is 1.08, where `[from, to]` is
  `text.goldSpan`, the gold line's own extent measured when it was drawn
  (plus two cells, so its last letter is never cut). This is the Library's one gold thing: the Vietnamese line.
  Gold mask not yet written is drawn as ink.
- **Motion:** at rest `write = 1` (the line is complete; so it is under
  reduced motion and in a still canvas). While the Lantern is on
  (`light.on > 0.05`), `write = min(1, (t·0.3) mod 1.7)`: the line writes
  itself left to right, holds, and starts again. The pages also take a soft
  pool of light near the pointer (capped at 0.49). The stars twinkle slowly.
  Nothing else moves.

### Writing on a page

Real letters on the codex page come from `pageText.ts`. They are drawn once
with the browser's text renderer into an offscreen canvas, then sampled per
cell by the scene, so they bend with the paper and are dithered like the
rest of the picture.

- **Page space:** `u` runs from −1 to 1 across the whole spread (0 at the
  gutter), `r` from 0 at the top of a page down to 0.5 (the writing lives in
  the top half). `codexPage` turns each cell into (u, r) along the page's
  curve and asks the masks for coverage there.
- **`PageText`** is `{ ink(u, r), gold(u, r), goldSpan }`: the two masks, each
  0..1, and `goldSpan = [from, to]`, where the gold line starts and ends in u
  (from its page margin, plus its `measureText` width and two mask pixels,
  that is two cells: `goldEnd`). `NO_TEXT` is all 0 (no
  writing) with `goldSpan` `[0, 0]`.
- **`PAGE_LINES`** is the copy: four English lines on the left page, four on
  the right, the second right line the Vietnamese translation of the first,
  in gold. Generic text about the app, never game script.
- **`rasterizePageText(lines, book, cell)`** draws them: left lines start at
  u = −0.80, right lines at u = 0.14, baselines at r = 0.10 + row·0.085
  (`lineOrigin(line, size)` gives the point in mask pixels), in `700` weight
  Cormorant Garamond (bundled in `app.css` for this). The approved mockup was
  drawn in Georgia 700 because its web font was blocked; Hieu kept Cormorant,
  and the weight and size here match that look: at 600 its hairlines broke
  up into stray cells. Ink is drawn in the red channel and gold in the green;
  each mask pixel's coverage (the channel times alpha) becomes ink through
  `coverageToInk(c) = smooth(0.2, 0.6, c)`: a glyph's faint antialiased edge
  is dropped and a stroke thinner than a cell, which still covers about half
  of it, keeps one solid cell instead of breaking into dots.
- **One mask pixel per dither cell:** `maskSize(book, cell)` makes the mask
  `round(width / cell)` × `round(0.42·height / cell)` pixels and the font
  `28·height/440 / cell` px, where `width` is the book's width (the whole
  spread, u −1..1) and `height` the hero's, both in CSS pixels, and `cell` is
  the hero canvas's cell in CSS pixels (its `cellPx` / `devicePixelRatio`:
  the hero uses `cellPx` 2, so 2 CSS px at 100 % scaling, about 1.14 at 175 %). So each mask pixel is
  sampled by exactly one cell. A mask at 1 px per CSS px did not match the
  cell grid at 175 % scaling, and the strokes broke into dots there.
  LibraryPage passes the content column's width (the book's width) and the
  cell. Line starts (u), rows (r) and `goldSpan` stay in page space, so they
  follow the book. Rebuild the mask (and hand a new `codexPage(text, half)`
  to the canvas) when the book, the hero or the display scaling changes.
  The left start is −0.80 (not −0.74) for the smallest window: at the 960 px
  minimum the column is 864 px, and the left page's two longest lines (about
  320 px at 28 px) end at u ≈ −0.05, short of the gutter (at −0.74 they ran
  into it). Being in u, the start stays inside the stacked page edges
  (|u| > 0.965) at every width.
- **Fonts must be loaded first:** a canvas does not wait for web fonts, so
  call it after `document.fonts.load(...)` for the 700 face, passing the text
  as the second argument (the face is split into latin and vietnamese files and
  only the files covering the text are loaded), otherwise the words, or just
  the Vietnamese letters, come out in a fallback face. Until then,
  draw with `NO_TEXT`.
- **No canvas:** where there is no 2D context (jsdom in tests) or the book is
  empty, it returns `NO_TEXT` and does not throw.

```mermaid
flowchart LR
  L[PAGE_LINES] --> R[rasterizePageText<br/>after fonts load,<br/>one mask px per cell]
  BOX[book: content column width,<br/>hero height] --> R
  CELL[cell = cellPx / devicePixelRatio] --> R
  R -->|offscreen canvas:<br/>red = ink, green = gold,<br/>coverage → smooth 0.2..0.6| M[PageText<br/>ink u,r · gold u,r · goldSpan]
  M --> C[codexPage text, half]
  BOX -->|half = column / 2·canvas width| C
  C -->|cell x,y → page u,r<br/>along the curve| D[DitherCanvas]
  BOX -.resize: rebuild.-> R
```

### The logo

The brand mark is a closed codex seen at an angle: a lapis cover with a gold
serif "B" on it, a gold page block on the right and a short lapis ribbon
inside the block. It is dithered and lit by the Lantern like the rest of the
art (the "strong" style Hieu chose from the mockups). Its gold is brand
chrome, exempt from the one-gold-thing rule.

- **Geometry** (`logo.ts`), in a 64-unit box: `LOGO_COVER`, `LOGO_EDGE` (the
  page block), `LOGO_RIBBON` (five points, with a notched end) and
  `LOGO_LETTER` (a "B" centred on x 26, baseline y 50.5, `600 41px
  "Cormorant Garamond"`, sheared by `matrix(1, -0.281, 0, 1, 0, 0)` so it
  follows the cover's slope). The mockup said 32 px, but its web-font request
  was blocked, so the look Hieu approved was drawn in Georgia, whose B is
  larger. Cormorant's B at 41 px matches it (about 24 units wide, 26 tall)
  and still clears the cover's edges by at least 4 units (about 8 at the
  top), which `logo.test.ts` checks from those glyph measurements (taken in
  the app's WebView with `measureText`: the 600 B at 32 px is 18.6 wide with
  a 20 px ascent, scaled by 41/32).
- **Parts:** `rasterizeLogoParts(size)` draws the shapes into an offscreen
  canvas 8 times the grid, each part in its own key colour (painted cover,
  page block, ribbon, letter, so later ones lie on top), and gives each cell
  the part most of its 64 samples show (a sample under half alpha counts as
  nothing). The result is a `LogoParts` map (`size`, `at(col, row)` → 0
  nothing, 1 cover, 2 page block, 3 ribbon, 4 letter). Like the page text it
  needs the font loaded first, and it returns an all-0 map where there is no
  2D context (jsdom).
- **Scene:** `codexLogo(parts)` (`scenes/codexLogo.ts`) picks the part at
  `(floor(x·size), floor(y·size))`, so it works whatever the canvas
  resolution or dpr. Off the book it is transparent (−1). The letter is
  always 1.08 (gold). The other parts run from a dark to a lit end with
  `lit = max(0, 1 − dist/1.25)`: cover 0.12 to 0.49, page block 0.5 to
  1.08, ribbon 0.16 to 0.46. Cover and ribbon stay under 0.5, so only the
  letter and the lit part of the page block can turn gold.
- **The light:** it sits at `(on·x, on·y)` of the canvas light. At rest
  (`on` 0) that is the top-left corner, so the still logo is bright top left
  and dark bottom right; under the pointer the light follows it (the
  Lantern) and eases back to the corner when the pointer leaves.
- **`LogoMark.svelte`** (`shared/ui/`, prop `size` in CSS pixels): a square
  box holding a `lantern` DitherCanvas labelled "Blue Codex" on the night
  ground. It rasterises at `gridFor(size) = min(size, 64)` cells and passes
  `cellPx = size / grid` (1 up to 64 px; above that use a multiple of 64, up
  to 256). It rasterises again once
  `document.fonts.load(LOGO_LETTER.font, 'B')` resolves, so the B
  is never left in a fallback face. The canvas grid itself is
  `size·dpr / cellPx` (cells are whole device pixels), which is why the
  scene samples parts by position.
- **Why small sizes are still frames:** a 16 to 32 cell grid has too few
  cells for the Bayer pattern to shade smoothly, so the dither reads as a
  fixed texture; the light still moves, but only a few cells change. The
  same part map at rest is what the app icon is made from.

```mermaid
flowchart LR
  G[logo.ts geometry<br/>64-unit box] --> R[rasterizeLogoParts grid<br/>8x supersample,<br/>majority vote]
  F[font loaded] -.rasterise again.-> R
  R --> P[LogoParts<br/>0 none · 1 cover · 2 pages<br/>3 ribbon · 4 letter]
  P --> S[codexLogo parts]
  LI[Lantern light<br/>rest = top-left] --> S
  S --> D[DitherCanvas<br/>in LogoMark]
```

### Making the app icon

The app icon and the favicon are the resting logo, made by a dev-only page, not by
hand. Run `npm run dev -w frontend`, open `http://localhost:1420/dev/icons` and
click "Write icon files". Re-run it after any change to the logo (geometry, scene
tones, the palette tokens).

- **Route:** `src/routes/dev/icons/+page.svelte`. It waits for the Cormorant
  Garamond 600 font, then for each size (16, 24, 32, 48, 64, 128, 256, 512)
  rasterises `min(size, 64)` cells, runs `codexLogo` at rest (light in the
  top-left corner), picks the tone with `tone` and the Bayer 8×8 threshold, and
  fills each cell `size / grid` pixels wide with no smoothing. Off the book is
  transparent; colours come from `readPalette('night')`. In a production build
  the page redirects to `/` and renders nothing.
- **Writing:** the button POSTs each PNG to `/__dev/icons/<name>`, served by the
  Vite plugin `frontend/vite-plugins/devIconWriter.js` (`apply: 'serve'`, so it
  never runs in a build). Only POST and only these names are accepted, anything
  else is 404, bodies over 2 MB are 413, and a request whose `Host` (or `Origin`, when sent) is not the dev server's own address (`localhost` or `127.0.0.1` on the dev port, plus `TAURI_DEV_HOST` when set) is 403, which also blocks DNS-rebinding and cross-site pages. The paths are fixed in the plugin, never
  taken from the request.
- **Allow-list:** `32x32.png` (32 px), `64x64.png` (64), `128x128.png` (128),
  `128x128@2x.png` (256), `icon.png` (512), `icon.ico` (16, 24, 32, 48, 64 and
  256 px entries, packed by `encodeIco` in `shared/dither/ico.ts`) into
  `backend/crates/blue-codex-app/icons/`, and `favicon.png` (64) into
  `frontend/static/`. `icon.icns` and the `Square*` store logos are not used on
  Windows and are left alone.

```mermaid
flowchart LR
  P[/dev/icons page<br/>logo at rest per size/] -->|PNG bytes, ICO via encodeIco| F[POST /__dev/icons/name]
  F --> V[devIconWriter plugin<br/>dev server only, allow-list]
  V --> I[backend/crates/blue-codex-app/icons/]
  V --> S[frontend/static/favicon.png]
```

## 6. Poster covers

A game's cover is the one picture that starts from a real image: a poster
Hieu drops into the cover editor. It is reduced to the same three tones, so
it sits with the drawn art. Code: `frontend/src/lib/shared/dither/convert.ts`
and `lightmap.ts`; the editor is described in
`frontend/docs/modules/library.md` (Covers).

**Stored:** a light map of 240×320 bytes (76,800), row by row, 0–255, plus
the settings. Defaults (`DEFAULT_COVER`): pixel `fine`, gold `0.05`,
brightness `0`, contrast `1.2`, detail `0.6`. The poster is never stored.

**Crop** (`cropBox`, `cropTo(img, iw, ih, { cx, cy, zoom })`): the crop
centre `cx`, `cy` in 0..1 of the poster and `zoom ≥ 1`. Zoom 1 is the
largest 3:4 box that fits; zoom z is z times smaller; the box is moved to
stay inside the poster. It is drawn with high-quality smoothing into one
240×320 canvas, made on first use and reused (a crop drag calls it often),
which always gives 240×320 RGBA.

**Conversion** (`toLightMap(rgba, settings)`), in order:

1. Greyscale, Rec. 709: `g = (0.2126 R + 0.7152 G + 0.0722 B) / 255`.
2. Edge detail, a 3×3 unsharp mask: `g + detail·(g − mean3x3)` (at the edges
   the mean is over the neighbours inside the image).
3. Auto levels from the 2nd and 98th percentiles: `q = (v − p2) / (p98 − p2)`,
   so dark and faded posters both read. A flat picture (range below 0.001)
   gets `q = 0.5`, a mid tone, and never NaN.
4. `(q − 0.5)·contrast + 0.5 + brightness`, clamped to 0..1, stored as
   `round(v·255)`.

**Cover tone map** (`lightMapScene(map, gold)`, at draw time, so gold is not
baked in): `cut` is the value at the `(1 − gold)` percentile of the map, then

```
L = v < cut ? 0.49·v : 0.82 + 0.2·min(1, (v − cut) / (1 − cut))
```

So everything below the cut stays dark and lapis (L ≤ 0.49) and only the
brightest part turns gold (L ≥ 0.82). The cut is taken on a 256-bin
histogram of the map, and **ties at the cut are included**: every value at
or above it is gold. Auto levels and contrast often flatten the top of a
poster into a plateau at 255 (a white background, a sky), and that whole
plateau turns gold, even when it is more than the gold share. This is
deliberate (ADR-0024): an earlier cap at 1.5× the gold share stepped the cut
past such plateaus and stripped the FFT poster of all its gold. The cost is
that a large white background can turn gold; lower the Gold slider (or
Brightness) for such a poster. With gold 0 nothing reaches gold. The cut is
never below one step above black, nor at the map's darkest value, so a mostly
black poster cannot turn its black gold and a flat picture (one mid-tone
plateau, step 3 above) gets no gold. The map is read with nearest sampling. The **lantern** adds
`0.16·light.on·exp(−d²/0.03)` (d measured with the aspect, so the light is
round) where `L < 0.82`: it lifts the dark and lapis parts and never touches
the gold.

**Cells:** Fine = 3 screen px per cell, Bold = 4 (`coverCellPx`, the
`cellPx` of DitherCanvas).

```mermaid
flowchart LR
  P[poster file] -->|createImageBitmap| B[bitmap, memory only]
  B -->|cropTo: 3:4 box, zoom| R[240×320 RGBA]
  R -->|toLightMap: grey, unsharp,<br/>auto levels, contrast/brightness| M[light map<br/>76,800 bytes]
  M -->|Save: set_cover| S[(cover.bin + cover.json)]
  S -->|get_cover| M2[light map]
  M2 -->|lightMapScene: gold cut,<br/>tone map, lantern| D[DitherCanvas<br/>fine 3 px / bold 4 px]
```

## 7. Don'ts

- No anti-aliasing, blur, drop shadows or opacity on dithered art.
- No non-integer scaling (it breaks the pattern into moiré).
- No fourth colour, no white, no gradients behind or over the art.
- Don't use gold for large areas; it is the accent.
- Don't dither text or UI. Dithering is for imagery only.
- **No particle effects:** no scattering pixels, no dust that gathers on
  scroll, no cells that fly about. Hieu tried it in a mockup and rejected it
  ("so ugly", ADR-0024). Motion is the lantern, the Threshold wipe, the lamp
  and slow twinkle, nothing else.
- Don't make a second gold thing on a screen (see
  [styling_guidelines.md](styling_guidelines.md#one-gold-thing-per-screen)); wrap art that
  must not compete in `withoutGold`.
- Don't ship a poster, or keep one: a cover stores only its light map.
