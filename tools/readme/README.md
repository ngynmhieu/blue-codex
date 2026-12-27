# The README's film and art

Makes the pictures in `docs/media/`, which the root README shows. Run it again
when a screen in the film has changed.

```powershell
node tools/readme/art.mjs     # banner.webp, know.png, read.png, show.png
node tools/readme/film.mjs    # walkthrough.mp4, walkthrough.webp
```

It needs Chrome (set `CHROME` to its path if it is not in Program Files),
`ffmpeg` on the PATH. When the development app is running it films from the same
server and leaves it running; otherwise it starts one. Change no code meanwhile. The
art takes a few seconds and the film about a minute and a half. Run them one
after the other.

```mermaid
flowchart LR
  sample[sample.js<br/>an invented game] --> chrome
  vite[Vite<br/>the app's real screens] --> chrome[headless Chrome<br/>empty profile]
  film[film.mjs<br/>moves the mouse, records] --> chrome
  art[art.mjs<br/>draws with the app's dither] --> chrome
  chrome -- frames --> ffmpeg --> media[docs/media/]
```

- `chrome.mjs` starts Vite and a separate headless Chrome, and closes both.
- `sample.js` runs in the page before the app. It stands in for the Rust
  backend and the capture card with *The Silver Spoon*, a game invented for
  the film, and two more invented covers.
- `film.mjs` walks through the Library, a game's page and Play, and opens
  "What the app reads" beside the game.
- `art.mjs` draws with `$lib/shared/dither`, so the art follows
  [the dithering guidelines](../../frontend/docs/dithering_guidelines.md).

**What is real in the film:** every screen, the live dither, the subtitles'
look and placement. **What is not:** the game, and the reader's answers. They
are scripted to come 0.33 s after a line is finished, the usual time measured
in the app.

**Never film a real game here:** no real script, Brief, translation or
picture of a game goes in the repository (ADR-0009).
