# Paper: pages that are real and drawn

For the Library as a book ([ADR-0042](../../docs/adr/0042-the-library-is-a-drawn-book.md)).
Code: `src/lib/shared/paper/`.

## The idea

A page of the book has to be two things: a normal page, with words to read, links to click and
names for a screen reader; and a picture, because only a picture can bend. `Paper` is the normal
page. It also paints a picture of itself, one pixel for each dither cell, and hands it out again
whenever something on it changes.

```mermaid
flowchart LR
  C["words, links, buttons"] --> P["Paper"]
  A["PaperArt: a drawing in a box"] --> P
  P -->|"where does each line stand?"| B["the browser"]
  B --> T["paint.ts writes the same words there"]
  A -->|"draws in grey"| T
  T --> I["the page's picture"]
  I --> BOOK["the book draws it, bent and in dots"]
```

The picture holds the page twice, one byte for each cell: **the paper with its art**, and **the
same with the words**. At rest the book shows the first, and the sharp words lie above it. While a
page moves it shows the second, and the sharp words are hidden.

## Rules

- **Words:** write them as usual. `Paper` finds each line, also where a long text breaks. The colour
  in the picture comes from the CSS variable `--tone` (0 dark, 0.5 paper, 1 gold), which stands
  beside the colour: `.bc-paper` is ink, `.quiet` and `.gold` inside it are the other two. Use no
  other colour on paper: orange and gold lines cannot be read there.
- **Words only for a screen reader** get `data-unpainted`.
- **Anything that is not words** (a picture, a frame, a plus) goes into a `PaperArt` that fills a
  positioned box: `<span class="box"><PaperArt draw={…} /></span>`. `draw(g, w, h)` draws in grey
  (`grey(0…255)`, blank paper is `PAPER`) into a box of `w` × `h` cells. A new `draw` function paints
  only that box again, so small movement is cheap: a stamp lifts this way. Do not change an attribute or a word on the
  page for each frame; that paints all of it. A background, border or image in CSS is **not** in the picture.
- **Focus** on paper is a ring of ink, because gold does not show on it.
- **No scaling or turning in CSS** around a `Paper`: give it its size on the screen and the
  size of its cells.

## How the words get to the same place

The browser rounds. It moves words that it draws to whole pixels, which are whole cells here, up to
1 px away. So `paint.ts` writes each line four times as large on a sheet of its own, and lays that
sheet, made smaller, on the exact place. The height of the letters is measured at the size they
have on the screen, where the browser rounds it too, and the line they stand on is put on a whole pixel of the
screen, as the browser does.

A picture is painted when the fonts of its words are there, and again if one arrives late. Pages
wait in a queue, one for each frame, so a new page does not stop one in motion.

**Check it** with `node tools/book/check.mjs` ([tools/book](../../tools/book/README.md)): it compares the drawn
words with the sharp ones in a real browser. The tests have no layout and cannot.
