# The Library as a book: what Hieu agreed to

The Library page is too empty beside the book and around the list of games. The answer is that
**the book is the page**: it fills the window, scrolling turns its pages, and the games are stamps
stuck on them. This folder holds the clickable prototype and what was decided. **It is being
built; the app still shows the old Library.** The plan is [plan.md](plan.md).

## Look at it

`npm install`, then open `prototype.html` in a browser with WebGL2 (it takes its font from
`node_modules`). Its games, covers and lines are invented. The switch "30 games / 1 game" and the
word "Prototype" in the bar are not part of the design. Play and Add a game do nothing.

![The stamps on the open book](stamps.jpg)
![A game's page](game.jpg)

## What it does

- **Opening:** the book lies in the night landscape, 86 % of the window wide, under "The codex that
  knows the story". Scrolling opens it to about 97 % and turns to the stamps.
- **Stamps:** many games on a page: 4 × 3 a page in a 2560 px window (24 on the open book), 3 × 2 in a
  1280 px one. With few games the stamps are larger. The last one is "Add a game".
- **Above the stamps:** only the number of games ("30 games"), top left. No heading, no line.
- **Pointing at a stamp** lifts it and lights its picture in gold.
- **Clicking it** (not built, see the table below): the stamp grows into the big cover while the page turns to the game's own page:
  cover on the left; title, "N people, N words", Play and "Where you left off" on the right. The wheel
  goes to the next or previous game. "All games" (an arrow in ink) or Esc goes back.
- **The paper is one thing:** words, stamps and Play are drawn in it in the same dots and bend with it.
  When a page is at rest, sharp words lie exactly over the drawn ones.

## What Hieu decided along the way

| Tried | Decision |
|---|---|
| Empty space left and right of the book | The book is as wide as the window |
| One game on each page | Many on a page, "like when you're collecting stamps" |
| A search box, then search written on the paper | **Left out.** Hieu wants a better idea first; do not build it |
| "Your games" and thin lines above the stamps | Removed; only the number of games stays |
| Lines about the app on the opening ("Every line, read ahead…") | **Meaningless to Hieu.** One famous line of the first translated game instead, in English and Vietnamese, with the game's title. The app reads it from the user's own game; the prototype keeps its old lines (2026-12-30) |
| A game's page inside the book, with "Where you left off" | **Not built.** Only the landing page changes; a click on a stamp opens the game's page as it is today (2026-12-30) |

Standing taste: calm motion in place, never particles; one font in three sizes; one gold thing on a
screen; no boxed controls lying on top of the book; no decoration without a meaning.
