# Play (frontend)

## Overview

Play shows the game and puts the Vietnamese under each English line. **Today only
the reading side and the fake game exist**; the Play page (`/play`) is a
placeholder until the capture card, sound and subtitle look are built.

```mermaid
flowchart LR
  video["a video element"] --> copy["picture.ts<br/>pictureCopier()"]
  copy -- "Grey: 1 byte per pixel" --> loop["readLoop.ts<br/>startReading()"]
  loop -- "readPicture()" --> rust["Rust: read_picture"]
  rust -- "Reading" --> loop
  loop -- "onReading(reading, timing)" --> page["the page shows<br/>subtitles and marks"]
```

## Structure

```
frontend/src/lib/modules/play/
├─ api.ts        types + readPicture, closePlay, openFakeGame
├─ index.ts      public API (api.ts only)
├─ picture.ts    a video's picture → grey bytes
├─ readLoop.ts   one read at a time, about 4 a second
├─ fake/         the fake game (development only)
│  ├─ scenario.ts   checks(): who talks when, and what should be seen
│  ├─ draw.ts       painter(): one moment of it → a canvas
│  └─ judge.ts      judge(): the reader's answers → passed, or what went wrong
└─ pages/        PlayPage (placeholder), FakeGamePage
```

## The fake game

A stand-in for the capture card and the game. It types invented lines into
speech bubbles that look like the real ones (same places, sizes and brightness),
and checks what the reader answers. It tests everything between the video and the
subtitle without the console, and without spoilers.

```
npm run fake-game
```

This opens the app on `/dev/fake-game` (it goes home in the installed app). Press
**Run all**; it takes about three minutes. Keep the window visible, and
do not change backend files meanwhile: that restarts the app.

```mermaid
flowchart LR
  sc["scenario.ts<br/>19 checks"] --> dr["draw.ts<br/>1920×1080 canvas"]
  dr -- "captureStream(60)" --> v["video"]
  v --> loop["picture.ts + readLoop.ts"]
  loop --> rust["Rust: Windows OCR, reader<br/>on the invented lines"]
  rust --> ju["judge.ts"]
  sc -- "what should be seen, and when" --> ju
  ju --> t["table: Passed, or Failed and why"]
```

A check fails when a right subtitle is missing, late (over 1 s after the last
letter; more for short text and slow reading) or disappears while its bubble is
open; when a subtitle belongs to no bubble of the last moments; when a mark
or message comes at the wrong time; when a read fails; or when the reader
restarts its OCR more or less often than the check's fault asks for (once for a
hang or an error, otherwise never). Results in the app, 2026-12-22 (19 of 19
passed, 0 wrong subtitles):

| Check | Last letter to subtitle |
|---|---|
| Plain line · two rows · next line in the same box | 453 · 496 · 280 and 475 ms |
| A short line, then a long one that starts like it | 649 and 257 ms |
| Pause in a line · two bubbles at once | 309 · 274 and 327 ms |
| Bubble that fades in and moves · bright flash | 377 · 461 ms |
| Very short line (needs a third equal read) | 654 ms |
| Cut at its first word · pressed too early: the next line | 371 · 290 ms |
| Eight unknown lines, then a known one | 312 ms, message on and off again |
| Slow reading (600 ms more per read, on purpose) | 1,843 and 1,849 ms |
| Reading hangs once · fails once: the next line | 322 · 277 ms |
| A line after menus and battle numbers | 260 ms, nothing for the menus |
| Line not in the script · no Vietnamese yet · Windows has no English | a mark, a mark, a message |

Usual delay **about 330 ms**; under 500 ms except after a very short line (650 ms)
and with a fault. Copying a picture takes 8 ms (15 at most) and OCR 16 ms. **The fake game is
easier to read than the real one**: its font is plainer and its scene has no art,
so real delays and misreads can be worse.

## Notes

- **One read at a time.** `startReading` copies the next picture only after the
  last answer, and not sooner than 250 ms after the last copy. A slow read means
  fewer reads, never an old picture.
- **After stop, nothing arrives**, not even an answer already on its way.
- **Errors do not stop the loop.** `onError` gets the sentence and reading goes on.
- **Raw bytes, not JSON.** A picture is about 2 MB; its size travels in the
  headers `width` and `height`.
- What Rust does with the picture: [play](../../../backend/docs/modules/play.md).
