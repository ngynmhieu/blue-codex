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
└─ pages/        PlayPage (placeholder)
```

## Notes

- **One read at a time.** `startReading` copies the next picture only after the
  last answer, and not sooner than 250 ms after the last copy. A slow read means
  fewer reads, never an old picture.
- **After stop, nothing arrives**, not even an answer already on its way.
- **Errors do not stop the loop.** `onError` gets the sentence and reading goes on.
- **Raw bytes, not JSON.** A picture is about 2 MB; its size travels in the
  headers `width` and `height`.
- What Rust does with the picture: [play](../../../backend/docs/modules/play.md).
