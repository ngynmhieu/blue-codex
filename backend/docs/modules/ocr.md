# OCR — reading the words in a picture (backend)

## Overview

Given a grey picture, this module returns its words and where each one stands.
It knows nothing about games or bubbles: [play](play.md) makes sense of the
words, and so does [lookup](lookup.md) for a part of the picture that the player drags over. The engine is Windows' own OCR, behind a small interface so another one
can take its place (ADR-0023, ADR-0028).

## From the game's picture to the subtitle

The whole way, in plain words. OCR is only the second step; everything after it
belongs to [play](play.md).

```mermaid
flowchart TD
  card["The Switch's picture comes in<br/>through the capture card"] --> copy["1. Four times a second the app<br/>copies the whole picture, in grey"]
  copy --> ocr["2. Windows OCR reads every word<br/>and says where it stands"]
  ocr --> rows["3. Rows that belong together<br/>become one text"]
  rows --> paper{"4. Is it on the bright, even<br/>paper of a speech bubble?"}
  paper -- yes --> dia["<b>Dialogue</b><br/>the name above it is the speaker"]
  paper -- no --> plain{"Is it narration<br/>of the script?"}
  plain -- yes --> nar["<b>Narration</b><br/>no speaker"]
  plain -- no --> menu["<b>Anything else</b><br/>a menu, a button, a number"]
  dia --> two["5. Wait until 2 reads in a row<br/>say the same: it is typed out"]
  nar --> agree["5. Wait until 2 reads mean the<br/>same sentence, even if the<br/>letters differ"]
  two --> find["6. Find it in the whole script"]
  find --> vi
  agree --> vi["7. Show the Vietnamese that was<br/>written for it ahead of time"]
  menu --> none["Nothing is shown, unless it is<br/>surely a line of the script"]
```

| | Dialogue | Narration | Anything else |
|---|---|---|---|
| Where it stands | on a speech bubble | on the scene itself | anywhere |
| Speaker | the name on the bubble | none | none |
| Background | still and even, easy to read | may move or flash, hard to read | – |
| Believed when | the same text in 2 reads | 2 reads agree on the sentence | never, unless it is surely a line of the script (12 letters or more) |
| On the screen | name and Vietnamese | Vietnamese | nothing, with that one exception |

Nothing here translates. OCR only has to read well enough to **recognise** a line that
already has its Vietnamese; the misread letters never reach the screen.

When a line gets no subtitle, "What the app reads" beside the game shows what OCR made of
it, and [the log](play.md#the-log) keeps it.

## Inside this module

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
├─ mod.rs       Picture (and its doubled() size), Area (around(), times()), Word, TextLine,
│               the OcrEngine interface, MakeEngine
└─ windows.rs   WindowsOcr, turn_back
```

## Notes

- **`MakeEngine` makes a fresh engine** on the thread that will use it. Play and lookup each
  make their own, so they never wait for each other.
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
