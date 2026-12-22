# OCR — reading the words in a picture (backend)

## Overview

Given a grey picture, this module returns its words and where each one stands.
It knows nothing about games or bubbles: [play](play.md) makes sense of the
words. The engine is Windows' own OCR, behind a small interface so another one
can take its place (ADR-0023, ADR-0028).

```mermaid
flowchart LR
  pic["Picture<br/>grey, one byte per pixel"] --> engine["OcrEngine::read"]
  engine --> win["WindowsOcr<br/>Windows.Media.Ocr, en-US"]
  win --> back["turn_back<br/>undo a wrong tilt"]
  back --> lines["TextLine → Word<br/>text + Area in picture pixels"]
```

## Structure

```
backend/crates/blue-codex-core/src/ocr/
├─ mod.rs       Picture, Area, Word, TextLine, the OcrEngine interface
└─ windows.rs   WindowsOcr, turn_back
```

## Notes

- **`Picture::new` checks the size** against the number of bytes and returns an
  error sentence. A wrong picture must never crash the app.
- **No English in Windows:** `WindowsOcr::new` fails with a sentence that says
  where to add it. It works offline once installed.
- **A wrong tilt is undone.** Windows sometimes believes a level picture is
  tilted. On one saved picture it said −4.3°, and every position was up to 67
  pixels off. Game text never tilts, so each box is turned back around the
  middle of the picture.
- **An error means "replace this engine".** The caller makes a new one.
- A `TextLine` is only what Windows saw side by side. Two bubbles at the same
  height can share one.
- **Speed:** 25 to 88 ms for a whole 1920×1080 picture on Hieu's PC.
