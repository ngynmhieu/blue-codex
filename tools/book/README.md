# Checking the book

The Library as a book ([plan](../../docs/library-book/plan.md)) is drawn by the graphics card. The tests
cannot see it, so there are two ways to look.

## `npm run book`

Starts the development app on `/dev/book`: the book, a slider that turns a page
by hand, and

- **Games:** 0 to 300 invented games, or **yours**, the games of this computer with their real covers (only in the app,
  not in a browser). Among the invented ones: number 5 has a slow cover, 9 none, 10 a broken one, 11 no Brief, 14 cannot be read.

- **Measure:** turns 20 pages and says how smooth that was, and whether the limits of the plan hold.
  Close other heavy programs first, and make the window as large as it goes.
- **Lose the graphics card / Give it back:** the book must stand still, with all its words, and
  then go on.

Without the app, in Edge or Chrome: `npm run dev -w frontend`, then open
`http://localhost:1420/dev/book`. The app's window uses the same engine as Edge.

## `node tools/book/check.mjs [folder]`

Opens `/dev/book` in a headless Chrome at four window sizes and compares the drawn words with the
sharp ones. It counts the ink in every column and every row, once in the page's picture and once on the screen, and
slides one shape over the other until they fit best; a long line in three parts. More than half a pixel in
any direction is an error, and so are shapes that are not alike. (Comparing the middles of the ink, as it first did,
reported errors on Windows where there were none.) With a folder it saves pictures of the pages
there. It needs Google Chrome; `CHROME` is its path if it is elsewhere, `CHROME_FLAGS` are more
flags (on Linux without a graphics card: `--no-sandbox --enable-unsafe-swiftshader`).

On Linux all lines are at most 0.45 px off. Drawn 0.8 px too far to the right on purpose, all 76 lines fail.
