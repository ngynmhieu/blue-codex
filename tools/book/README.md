# Checking the book

The Library as a book ([plan](../../docs/library-book/plan.md)) is drawn by the graphics card. The tests
cannot see it, so there are two ways to look.

## `npm run book`

Starts the development app on `/dev/book`: the book with invented pages, a slider that turns a page
by hand, and

- **Measure:** turns 20 pages and says how smooth that was, and whether the limits of the plan hold.
  Close other heavy programs first, and make the window as large as it goes.
- **Lose the graphics card / Give it back:** the book must stand still, with all its words, and
  then go on.

Without the app, in Edge or Chrome: `npm run dev -w frontend`, then open
`http://localhost:1420/dev/book`. The app's window uses the same engine as Edge.

## `node tools/book/check.mjs [folder]`

Opens `/dev/book` in a headless Chrome at four window sizes and compares where the drawn words and the
sharp words are. More than half a pixel is an error. With a folder it saves pictures of the pages
there. It needs Google Chrome; `CHROME` is its path if it is elsewhere, `CHROME_FLAGS` are more
flags (on Linux without a graphics card: `--no-sandbox --enable-unsafe-swiftshader`).

On Linux a few lines were up to 0.65 px off: there the browser moves single letters to whole pixels.
