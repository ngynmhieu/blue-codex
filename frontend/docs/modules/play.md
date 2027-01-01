# Play (frontend)

## Overview

Play shows the game from the capture card, plays its sound, and puts the
Vietnamese over the picture for each English line of dialogue or narration. It starts from a game's page and
goes straight to the picture (`/play/<id>`); Leave goes back to that page. Reading and the card are independent: a fault on
one side never stops the other.

```mermaid
flowchart LR
  entry["PlayEntry.svelte<br/>on the game's page"] -- "saves the card and<br/>the hero's name" --> saved[("settings.ts")]
  entry -- "Play" --> page["PlayPage.svelte<br/>owns the reading session"]
  saved --> page
  page --> stage["Stage.svelte"]
  side["Settings.svelte<br/>HeardList.svelte"] --> stage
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
  lens["Lens.svelte<br/>lens.ts"] --> stage
  video -- "a drag" --> lens
  lens -- "translateArea()" --> look["Rust: translate_area"]
```

## Structure

```
frontend/src/lib/modules/play/
├─ api.ts        types + checkPlay, openPlay, updateGameText, readPicture, closePlay, translateArea, cancelLookup, openFakeGame
├─ index.ts      public API (api.ts only)
├─ card.ts       which device is the card; opens it and gets it back
├─ devices.ts    the real card, over the browser's device API
├─ watch.ts      frozen, no picture, or the PC slept
├─ settings.ts   what Play remembers
├─ place.ts      which subtitles fit, where, and how large
├─ lens.ts       where the Vietnamese of a dragged area goes
├─ colour.ts     the colour of a text in the picture
├─ tear.ts       the torn edge of a dragged area, and the dark around it
├─ shadow.ts     how strong the shadow behind the words must be
├─ heard.ts      the last texts read and what became of them
├─ messages.ts   what the stage says when something is wrong
├─ fonts.ts      loads the subtitle letters before playing
├─ picture.ts    a video's picture → grey bytes, whole or a part
├─ readLoop.ts   one read at a time, about 4 a second
├─ fake/         the fake game (development only)
│  ├─ scenario.ts   checks(): who talks when, and what should be seen
│  ├─ card.ts       fakeCard(): the fake game as a capture card, with faults
│  ├─ draw.ts       painter(): one moment of it → a canvas
│  └─ judge.ts      judge(): the reader's answers → passed, or what went wrong
├─ testCard.ts   a card for the unit tests
├─ widgets/      Stage, Subtitles, Lens (translate an area), Settings and HeardList (the panels beside the game, on Side), PickList
└─ pages/        PlayEntry (Play's part of a game's page), PlayPage, FakeGamePage
```

## Before playing

`PlayEntry` stands under the title on a game's page
([ADR-0030](../../../docs/adr/0030-a-games-page-starts-play.md)): the **Play**
button and two lines. The button is a gold handheld console with its word, on no plate:
pointed at, its two controllers click on and its screen lights up; it stays so while Play starts.

| Line | Usually | Otherwise, in the same place |
|---|---|---|
| Vietnamese | "Vietnamese ready", or "12 of 6,071 sentences in Vietnamese" | "No Vietnamese yet. You can still play." with **Add it**; a script that cannot be read; damaged (the previous copy is used); translations that do not match; Windows cannot read English |
| Card | "UGREEN 25854, with sound" | none found (it shows up by itself when plugged in); which one is it? (each device is a link); Windows refuses (Retry) |

**Only a missing card stops Play.** Anything else costs the subtitles, not the game.

It asks only what it cannot know:

```mermaid
flowchart TB
  open["the game's page opens"] --> known{"is it clear which<br/>device is the card?"}
  known -- no --> ask["names every device"] --> play
  known -- yes --> play["Play pressed"]
  play --> name{"a hero to name, translations<br/>that use it, and never asked?"}
  name -- yes --> hero["asks what you named the hero"] --> play2["Play pressed again"] --> go
  name -- no --> go["the picture"]
```

- **There is nothing to change here.** The page says which card it will use; another card,
  another sound or another name for the hero is changed beside the running game ("The
  settings", below), where you see and hear the difference.
- **The camera stays off while you look at the page.** The web view hides the names and
  ids of devices until the app has used a camera. Until then the page trusts the card used
  before. Play looks for real; if the card is gone, the page says so and stays.
- **Add it**, and "Update the game's text" under Notes, take a new script and
  translations from a folder ([how](../../../backend/docs/modules/play.md)).
- A quick Play waits until the game was looked at (so the saved hero's name is used),
  and up to 2 seconds for the subtitle letters to load.

## The stage

The picture fills the space under the title bar, or the whole screen, with black
beside it when the shape differs. The controls stand at the top, because the
subtitles need the bottom, and hide with the mouse pointer after 3 seconds (not while
a panel is open).

| Button (`shared/ui`: `buttons.ts`, `DitherButton`) | At rest | Pointed at |
|---|---|---|
| Leave | a closed door | it opens, gold light falls on the step |
| What the app reads | a speech bubble | its two rows of text are typed to the end and it turns gold; it stays so while its panel is open |
| Settings | a gear | it turns by two teeth and turns gold; it stays so while the settings are open |
| Full screen | a small screen | it grows and fills with gold; in full screen it is large and shrinks |

The word shows beside the button only when you point at it or reach it with the keyboard.
A dark edge around each picture keeps it visible on a bright scene.

| Key | Does |
|---|---|
| F, or double click | full screen on and off (Esc also leaves it) |
| M | mute |
| Esc, or a click on the picture | closes the panel beside the game |
| Drag over the picture | translates the text there (next part); then Esc or a click goes back to the game |

### Translate an area

For text that is not part of the story: hold the left button, drag over it, let go
([ADR-0044](../../../docs/adr/0044-a-small-model-for-text-outside-the-script.md)). `Lens.svelte`
does it all on its own layer over the video.

```mermaid
stateDiagram-v2
  [*] --> Game
  Game --> Dragging: pressed and moved more than 6 px<br/>(the picture is held)
  Dragging --> Waiting: let go
  Dragging --> Game: tiny area (under 30×20 on the layer),<br/>Esc, or the pointer is lost
  Waiting --> Shown: the answer
  Shown --> Dragging: another area, on the same held picture
  Waiting --> Dragging: another area (the running one is cancelled)
  Waiting --> Game: click, Esc
  Shown --> Game: click, Esc
```

- **The picture is held, the game is not.** The Switch goes on, and so do the sound, the
  reading and the subtitles, which are only hidden, like the buttons and messages at the
  top. A line that is still open is there afterwards.
- **A click keeps its meaning:** up to 6 px of movement it closes the panel, and a double click
  is full screen. While the picture is held, a click or Esc only goes back to the game; an open
  panel stays. Between the buttons at the top a drag can start too.
- **Where the words go** (`lens.ts`): a list of names stands beside the area, on the side with more
  room, each name at its own row; names in the same row are joined with " · ". Anything else, or
  a list that does not fit there, stands under the area, or above it. Near the right edge single
  rows end where the area ends, so they stay close to it. The letters shrink
  to 24 px only to fit. If that is not enough, as when the whole
  picture is selected, they stand on the area itself, which then goes dark too, down to 18 px.
- **How the words look:** as large as the English and in its colour, in the subtitles' font.
  The size comes from the height of a capital letter, which the core measures from the boxes of
  the words; names that differ by less than a fifth get one size, 24 to 90 px. The
  colour (`colour.ts`) comes from the held picture: what is most common in a thin rim around the
  text is behind it, and the pixels furthest from that are the letters. Light letters win over
  their dark outline. A dark colour is made stronger and lighter until it can be read on the
  darkened picture. A dark grey or brown, or a text that does not stand out, keeps the
  subtitles' colours, with gold for a name over a description.
- **The torn edge** (`tear.ts`): the dark around the area is drawn in cells of 2 px, like the app's
  art. How rough it is depends on the place on the screen, so the edge does not jitter while you
  drag. While the answer is made the edge moves slowly; with the answer it stops where it is.
  At rest nothing is drawn.
- **After 2 seconds** without an answer it says that the first time can take a minute, as the
  model has to be loaded. "Nothing to translate here" means that Windows read nothing, or
  only numbers and short marks such as "HP". Short menu words such as "OK" are translated.
  Anything wrong is a sentence under what was found
  ([backend](../../../backend/docs/modules/lookup.md#the-model)).
- **It also ends** when full screen starts or ends, the window is hidden, or the picture is lost
  or changes its size. Every end cancels a running translation.
- **In full screen Esc is the lens's first:** the browser lends it the key meanwhile, so the
  first press ends the lens and the next one leaves full screen.
- Coordinates: the layer is 1920 wide like the subtitles', and as high as the picture's shape
  asks (1080 for 16:9). `cutOut` in `picture.ts` works in the
  video's own pixels, so a 1280×720 picture works as well.

### The panels beside the game

The speech bubble opens "What the app reads", the gear opens the settings. The game steps
aside: the picture shrinks to the left and the panel stands beside it (`Side`: 440 px, at most
half the width), uncovered by dither cells. Neither the game nor a subtitle is covered, and
both go on. One panel is open at a time; the other button changes to its panel, and the
same button closes it.

### What the app reads

`HeardList` shows the last 30 texts, newest first, live. Each has the speaker (none for narration), the English as it
was read (so a misread word shows) and its Vietnamese, or one of:

| It says | Meaning |
|---|---|
| Reading… | still being typed, or not read often enough |
| Not found in the script | finished, and no line of the script fits |
| Fits several lines of the script | and their Vietnamese differs |
| No translation yet | found, but not translated |
| Not part of the story, so left out | finished text of 12 letters or more that is neither dialogue nor narration: a menu, a button |
| Gone before it was finished | it closed while it was being read |

```mermaid
flowchart LR
  rust["Rust: Reader::heard()<br/>on the screen now"] -- "Reading.heard" --> loop["readLoop.ts"]
  loop --> keep["heard.ts: keep()<br/>and the lines that have gone"] --> list["HeardList.svelte"]
```

Another session begins an empty list. The log
([backend, The log](../../../backend/docs/modules/play.md#the-log)) has everything, also
short menu words.

### The settings

Every change counts at once
([ADR-0032](../../../docs/adr/0032-play-settings-stand-beside-the-game.md)).

```mermaid
flowchart LR
  side["Settings.svelte"] -- "card, sound" --> stage["Stage.svelte"]
  side -- volume --> stage
  side -- "hero's name" --> page["PlayPage.svelte"]
  stage -- "another card: close, open" --> card["card.ts"]
  stage -- "another sound: listen()" --> card
  stage -- "the choice" --> page
  page -- saves --> saved[("settings.ts")]
  page -- "another name:<br/>a new session" --> rust["Rust: open_play"]
```

| Setting | What it lists | A change |
|---|---|---|
| Card | every camera Windows has | opens that card, with its own sound |
| Sound | "The card's own sound" if it has one, every other sound input, "No sound" | only the sound changes; the picture goes on |
| Volume | a bar; it says "Volume, muted" while muted | moving it also ends mute |
| The hero's name | only when the game has a hero and translations | counts when you leave the field or press Enter; subtitles start again with it. Empty means the name in the game's text |
| Translation model | the model for [areas](#translate-an-area); there is only one | nothing to change yet |

A gold diamond slides to what you pick (`PickList`). A device that is plugged in or out
changes the lists while they are open. The stage never saves the choice itself, so the fake
game cannot replace your real card.

`PlayPage` reads the saved card and hero's name and opens the reading session while the picture already shows. If it does not
open, the reason shows for 12 seconds and the game goes on without subtitles. Every
session that was opened is closed when you leave, even one that opens too late.

Opened by its address before a card was ever chosen, it goes back to the game's page.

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
| The sound stopped | it ended and did not open again | Retry |
| The card sends 1280×720 | any size but 1920×1080 | shown for 12 s |

**A line that is not in the script says nothing on the screen**, however many come: menus
and signs are read too, and the message was in the way (Hieu). The log has them
([backend, The log](../../../backend/docs/modules/play.md#the-log)). A line with no
translation yet, or one that fits several places, still gets a small mark.

HDR cannot be seen from the window, so the size message also says to turn it off
when the colours look pale.

**Nothing old is shown.** The subtitle goes when the card is lost, reopened, or the
window was hidden, and reading starts again only with a new frame. An answer for a
picture from before is thrown away.

**Narration**, the text on the scene without a speech bubble, shows as its Vietnamese alone,
with no name and no space for one
([backend](../../../backend/docs/modules/play.md#following-the-narration)).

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
  Playing --> Opening: another card is picked
  Playing --> Playing: another sound is picked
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
speech bubbles that look like the real ones (same places, sizes and brightness), shows
invented narration in centred rows on its moving scene,
and checks what the reader answers. It is played on the real stage as if it came
from the card, so it tests everything but the card itself, without the console and
without spoilers.

```
npm run fake-game
```

This opens the app on `/dev/fake-game` (it goes home in the installed app). Press
**Run the reader checks** (about three minutes) and **Run the card checks**
(about two minutes). Keep the window visible, and
do not change backend files meanwhile: that restarts the app.

```mermaid
flowchart LR
  sc["scenario.ts<br/>29 checks"] --> dr["draw.ts<br/>1920×1080 canvas"]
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
open; when a subtitle belongs to no bubble of the last moments; when narration has a name, or stays next to the line after it; when a mark
or message comes at the wrong time; when a read fails; or when the reader
restarts its OCR more or less often than the check's fault asks for (once for a
hang or an error, otherwise never). Results in the app, 2026-12-22 (19 of 19
passed, 0 wrong subtitles). The two checks for narration, one with a flash and one with a
line of dialogue right after it, came later and have not been run in the app yet:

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
