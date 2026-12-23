# Play (frontend)

## Overview

Play shows the game from the capture card, plays its sound, and puts the
Vietnamese over the picture for each English line. The page (`/play`) starts with a
setup and then shows the stage. Reading and the card are independent: a fault on
one side never stops the other.

```mermaid
flowchart LR
  setup["Setup.svelte<br/>game, card, hero's name"] -- "Start" --> page["PlayPage.svelte<br/>owns the reading session"]
  page --> stage["Stage.svelte"]
  card["card.ts<br/>opens and recovers the card"] -- "picture + sound" --> stage
  stage --> video["the video"]
  video --> copy["picture.ts<br/>pictureCopier()"]
  copy -- "Grey: 1 byte per pixel" --> loop["readLoop.ts<br/>startReading()"]
  loop -- "readPicture()" --> rust["Rust: read_picture"]
  rust -- "Reading" --> loop
  loop -- "reading" --> subs["Subtitles.svelte<br/>place.ts, shadow.ts"]
  video -- "frames" --> watch["watch.ts"]
  copy -- "how it looks" --> watch
  watch -- "reopen" --> card
  watch --> msg["messages.ts<br/>one sentence"]
  card --> msg
  subs --> stage
```

## Structure

```
frontend/src/lib/modules/play/
├─ api.ts        types + checkPlay, openPlay, updateGameText, readPicture, closePlay, openFakeGame
├─ index.ts      public API (api.ts only)
├─ card.ts       which device is the card; opens it and gets it back
├─ devices.ts    the real card, over the browser's device API
├─ watch.ts      frozen, no picture, or the PC slept
├─ settings.ts   what Play remembers
├─ place.ts      which subtitles fit, where, and how large
├─ shadow.ts     how strong the shadow behind the words must be
├─ messages.ts   what the stage says when something is wrong
├─ fonts.ts      loads the subtitle letters before playing
├─ picture.ts    a video's picture → grey bytes
├─ readLoop.ts   one read at a time, about 4 a second
├─ fake/         the fake game (development only)
│  ├─ scenario.ts   checks(): who talks when, and what should be seen
│  ├─ card.ts       fakeCard(): the fake game as a capture card, with faults
│  ├─ draw.ts       painter(): one moment of it → a canvas
│  └─ judge.ts      judge(): the reader's answers → passed, or what went wrong
├─ testCard.ts   a card for the unit tests
├─ widgets/      Setup, Stage, Subtitles
└─ pages/        PlayPage, FakeGamePage
```

## The setup screen

| Row | Shows | Problems, in the same row |
|---|---|---|
| Game | only when there are several; the last one played comes first | |
| Card | the card it found; every camera is in the list | none found, not sure which, Windows refuses (Retry) |
| Sound | the input that belongs to the card, or "No sound" | |
| Hero's name | only for a game with a hero to name; remembered per game | |
| Text | how many sentences are translated | no script, damaged (the previous copy is used), translations that do not match, Windows cannot read English |

**Only a missing card stops Start.** Anything else costs the subtitles, not the game.
"Update the game's text" takes a new script and translations from a folder
([how](../../../backend/docs/modules/play.md)). A card plugged in now shows up by
itself. Start waits until the picked game was looked at (so the saved hero's name is
used), and up to 2 seconds for the subtitle letters to load.

## The stage

The picture fills the space under the title bar, or the whole screen, with black
beside it when the shape differs. The controls stand at the top, because the
subtitles need the bottom, and hide with the mouse pointer after 3 seconds.

| Key | Does |
|---|---|
| F, or double click | full screen on and off (Esc also leaves it) |
| M | mute |

`PlayPage` opens the reading session while the picture already shows. If it does not
open, the reason shows for 12 seconds and the game goes on without subtitles. Every
session that was opened is closed when you leave, even one that opens too late.

While the stage is open the PC and its screen stay awake (a controller does not
count as using the PC).

**Messages** (`messages.ts`), one at a time, the first that applies:

| Sentence starts with | When | Then |
|---|---|---|
| Capture card disconnected | its picture ended, or it is not there | looks for it by itself |
| The card does not send its picture | it refuses to open: another program has it, or (likely) the Switch is off | tries again every 2 s; Retry |
| Windows does not let Blue Codex use the card | privacy settings | Retry |
| The picture stopped | no new frame for 2 s, and again after reopening it once (while it reopens: "Opening the capture card…") | Retry; goes away when frames come |
| No picture from the Switch | one flat colour for 3 s, and no line on it | goes away with the picture |
| Reading the text stopped / Subtitles stopped | the reader fails | keeps trying |
| These lines are not in this game's text | 8 unknown lines in a row | goes away with a known line |
| The sound stopped | it ended and did not open again | Retry |
| The card sends 1280×720 | any size but 1920×1080 | shown for 12 s |

HDR cannot be seen from the window, so the size message also says to turn it off
when the colours look pale.

**Nothing old is shown.** The subtitle goes when the card is lost, reopened, or the
window was hidden, and reading starts again only with a new frame. An answer for a
picture from before is thrown away.

How the subtitles look and where they go:
[styling guidelines](../styling_guidelines.md), "Subtitles over the game".

## The capture card

`card.ts` decides which device is the card, opens it, and gets it back. It talks to
a `CardSource`: `devices.ts` is the real one, over the browser's device API.
Why the window does this: [ADR-0029](../../../docs/adr/0029-the-window-owns-the-card.md).

**Which device.** `choose()` takes the last choice (by id, then by name), else the
only device named like a capture card and not like a webcam. Otherwise it returns
null and the user picks. The sound must belong to the card: the last choice, a
device in the same box, or one with the card's name in its own.

```mermaid
stateDiagram-v2
  [*] --> Opening
  Opening --> Playing: picture is open (sound follows)
  Opening --> InUse: another program has it
  Opening --> NotAllowed: Windows refuses
  Opening --> Disconnected: no such device
  Playing --> Disconnected: the picture's track ends
  Disconnected --> Playing: looked every 2 s, and when<br/>Windows reports a device
  Disconnected --> InUse: there again, but refused 3 times
  InUse --> Opening: every 2 s, or Retry
  NotAllowed --> Opening: Retry
  Playing --> SoundStopped: sound ended and<br/>did not open again
  SoundStopped --> Playing: Retry, or a device change
```

- A picture smaller than 1920×1080 is asked for the full size once more. If it
  stays small, the card stays open. The stage goes by the size of the picture itself, so
  a change while playing is noticed too.
- Every attempt has a number; a picture that arrives for an older one is closed.

**Is the picture alive?** `watch.ts` is told about every frame and looks at the
grey pictures the reader copies:

| Answer | When |
|---|---|
| `frozen` | no new frame for 2 s |
| `no_picture` | one flat colour for 3 s (black, or a plain "no signal") |
| `slept` | more than 10 s between two checks: the PC was asleep |

A hidden window gets no frames, so nothing counts while it is hidden, and waiting
starts again when it shows.

**What is remembered** (`settings.ts`, local storage key `blue-codex.play`): the card
and sound, volume and mute, the last game, and the hero's name for each game.
"No sound" is remembered for the card it was picked for. Damaged settings become the
defaults.

## The fake game

A stand-in for the capture card and the game. It types invented lines into
speech bubbles that look like the real ones (same places, sizes and brightness),
and checks what the reader answers. It is played on the real stage as if it came
from the card, so it tests everything but the card itself, without the console and
without spoilers.

```
npm run fake-game
```

This opens the app on `/dev/fake-game` (it goes home in the installed app). Press
**Run the reader checks** (about two and a half minutes) and **Run the card checks**
(about two minutes). Keep the window visible, and
do not change backend files meanwhile: that restarts the app.

```mermaid
flowchart LR
  sc["scenario.ts<br/>27 checks"] --> dr["draw.ts<br/>1920×1080 canvas"]
  dr --> fc["fake/card.ts<br/>faults on purpose"]
  fc -- "captureStream(60)" --> v["Stage.svelte"]
  v --> loop["picture.ts + readLoop.ts"]
  loop --> rust["Rust: Windows OCR, reader<br/>on the invented lines"]
  rust --> ju["judge.ts"]
  v -- "its messages" --> ju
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

**The card checks** act a line, then break the card, repair it, and act another line,
which must be read as before. They also fail when a message is missing, late, still
there after the repair, or another one than expected, and when the webcam next to the
card is opened. Results in the app, 2026-12-23: 8 of 8 passed, 400 to 470 ms from the
last letter to the subtitle, before and after each fault.

| Check | What the page must do |
|---|---|
| The card is unplugged | say so, find it again under its new id |
| Unplugged three times, with a webcam there | the same, and never open the webcam |
| Another program takes the card | say so, open it again when it is free |
| Windows refuses the camera | say where to allow it, open it on Retry |
| The picture freezes | reopen once, then say so, go on when frames come |
| The Switch sleeps (black) | say there is no picture, go on by itself |
| The sound is lost | reopen it, or say so; the picture and subtitles go on |
| A picture of 1280×720 | warn for 12 s, still read the lines |

Checked by hand in the app: in full screen the subtitle layer covers exactly the
picture (both 2560×1440), and a minimised window keeps reading (Windows still counts
it as visible).

## Notes

- **One read at a time.** `startReading` copies the next picture only after the
  last answer, and not sooner than 250 ms after the last copy. A slow read means
  fewer reads, never an old picture.
- **After stop, nothing arrives**, not even an answer already on its way.
- **Errors do not stop the loop.** `onError` gets the sentence and reading goes on.
- **Raw bytes, not JSON.** A picture is about 2 MB; its size travels in the
  headers `width` and `height`, next to the session's number in `session`.
- What Rust does with the picture: [play](../../../backend/docs/modules/play.md).
