# Blue Codex · Dithering style guide

Dithered imagery is the signature look of Blue Codex, and Hieu explicitly loves it. Every picture in the app (hero, feature art, empty states, game covers we draw ourselves) follows this guide. Do not substitute photos, gradients, 3D renders, AI-generated illustrations, or a different dither (Floyd–Steinberg, halftone dots, noise) without asking Hieu.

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

Recurring motifs: the open codex, the brand diamond (a rhombus with short cross-ticks), stacked pages, a constellation (characters and their relationships), and a gold underlined line (the gloss).

## 4. The tools

All in `tools/dither/`. Run them with any Python that has numpy (no PIL needed; they write PNGs directly).

| File | Makes |
|---|---|
| `codex_hero.py OUT_DIR` | `hero-codex.png` (dithered, 1440×960) and `hero-gray.png` (the brightness map, useful for tuning). A numpy-projected 3D open book with arched pages, gutter shadow, text lines, one gold glossed line, the diamond and rays |
| `small_art.py OUT_DIR` | `art-read`, `art-remember`, `art-gloss`, `art-moon`, `art-gem` (160–200 px, field-700 ground) |
| `live-dither-featurecard.html` | The FeatureCard component: the same three scenes drawn live on a 120×120 `<canvas>` in the browser, reading the palette from CSS variables. This is the pattern to port into Svelte (`<canvas data-scene>` + an `onMount` that fills `ImageData`). It needs `frontend/src/lib/shared/styles/tokens.css` loaded, otherwise the colours fall back to black |

To make a new picture: copy `small_art.py`, add a function that returns a brightness array `L` in a 0..1 grid (`x`, `y` from `grid(W, H)`), and pass it to `dither()`. Check `hero-gray.png`-style output first if the result looks muddy.

## 5. In the app (Svelte)

- **Live art** (hero, cards, anything themed): `DitherCanvas.svelte` in `frontend/src/lib/shared/dither/`. It takes a `scene` (a function `(x, y, t, light, aspect) => L`, in `scenes/`: `book`, `bookCutout`, `gem`, `crest`, `stars`, and the factory `skyScene(points, links, selected, matches)` for the Cast sky; `withoutGold(scene)` wraps any scene so it never reaches the gold tone, for art that must not compete with a screen's one gold thing), a `ground` (`'night'` or `'field'`, the dark tone), `cellPx` (3 or 4 device pixels per cell), and optional `lantern` (the pointer or focus moves a soft light the scene can use), `animated` and `label` (adds `role="img"`; without it the canvas is `aria-hidden`). It fills its parent, so put it in a `position: relative; overflow: hidden` box whose background is the dark tone. A scene value below 0 is transparent.
- **How it draws:** `cells.ts` picks a whole number of cells per device pixel, so there is no moiré at 125 % or 150 % scaling; `engine.ts` is the one shared `requestAnimationFrame` loop (30 fps cap, skips off-screen canvases, draws once under `prefers-reduced-motion`); the palette is read from the tokens by `palette.ts`. A canvas with neither `lantern` nor `animated` is drawn once, and again on resize and whenever its `scene` prop changes (so a new selection shows even under reduced motion); a lantern canvas animates only while its light is still easing.
- The PNGs `hero-codex.png` and `art-gem.png` are no longer shipped in `static/art/`; the live scenes `book` and `gem` replaced them. The generators in `tools/dither/` remain the reference for new scenes.
- Art panels use `--radius-sm` and the dark tone as their background, so edges never flash white while loading.

## 6. Don'ts

- No anti-aliasing, blur, drop shadows or opacity on dithered art.
- No non-integer scaling (it breaks the pattern into moiré).
- No fourth colour, no white, no gradients behind or over the art.
- Don't use gold for large areas; it is the accent.
- Don't dither text or UI. Dithering is for imagery only.
