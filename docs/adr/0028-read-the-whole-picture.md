# ADR-0028: The reader reads the whole picture, one read at a time

- **Status:** Accepted. Replaces the fixed dialogue-box area of ADR-0022. Amended by
  ADR-0036: narration is finished in another way
- **Date:** 2026-12-22
- **Deciders:** Hieu (approved the Play design and this plan); Claude (the details)

## Context

ADR-0022 planned to watch one fixed dialogue-box area and to read a cut-out once
the area stops changing. Five saved pictures of the game showed that speech
bubbles move and that two can be open at once, so there is no fixed area.

Measured on Hieu's PC on 2026-12-22:

- Windows OCR reads a whole 1920×1080 picture in 25 to 88 ms.
- Copying a full video picture and turning it grey takes about 5.5 ms.
- Windows once took a level picture for tilted by 4.3 degrees.

## Decision

- **Read the whole picture about four times a second.** The window sends grey
  bytes to Rust with a command.
- **One read at a time.** The window sends the next picture only after the
  answer, and copies it at that moment. No queue exists, so an old picture can
  never be read late.
- **"Finished" is decided on the text, not on the pixels:** the same text in two
  reads in a row (three for very short text).
- **The `windows` crate is a direct dependency of the core**, on Windows only, for
  `Windows.Media.Ocr`. Tauri already uses the same version.
- **Positions are turned back** when Windows reports a tilt.

## Alternatives considered

- **Find the bubbles in the picture first and read only those.** Fewer pixels to
  read, but a second thing that can fail, and reading is already fast enough. It
  stays open if real reads turn out slow (over 200 ms).
- **Send pictures as events, without waiting.** It needs a queue and a rule for
  dropping old pictures. Waiting for the answer gives both for free.

## Consequences

- Menus and button hints are read too. They must be told apart from dialogue
  (see `backend/docs/modules/play.md`).
- About 8 MB a second goes from the window to Rust. It stays inside the PC.
- If the core is ever built for another system, it needs another OCR engine.
