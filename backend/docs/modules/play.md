# Play — from the English on the screen to its Vietnamese (backend)

## Overview

This module turns the words read from each picture into subtitles. It puts the
words together as texts, follows each one until it is sure of it, finds it in the
game's script, and returns the stored Vietnamese. Reading the words is the
[ocr](ocr.md) module's work; its page also shows
[the whole way in plain words](ocr.md#from-the-games-picture-to-the-subtitle).

Two kinds of text get Vietnamese (ADR-0036): **dialogue**, on a speech bubble with a
speaker, and **narration**, on the scene itself without one. Menus get
nothing: other text on the scene must surely be a line of the script (12 letters or more).

```mermaid
flowchart LR
  tool["tools/script/split_script.py<br/>run once"] --> lines["script/lines.jsonl"]
  lines --> script["play::Script"]
  script --> finder["play::Finder"]
  words["words from OCR"] --> group["group()"]
  group --> reader["play::Reader"]
  reader -- "text on the scene" --> narration["play::narration"]
  narration -- "find_plain, begins" --> finder
  narration -- "the place, once<br/>2 reads agree" --> reader
  reader -- "bubble text, speaker,<br/>last line found" --> finder
  finder --> answer["Found, Unsure or NotFound"]
  vi["translations/sentences.jsonl"] --> tr["play::Translations"]
  names["translations/speakers.json"] --> tr
  answer --> sub["subtitle()"]
  tr --> sub
  sub --> out["View: speaker + Vietnamese,<br/>or the reason for a mark"]
```

## Structure

```
backend/crates/blue-codex-core/src/play/
├─ mod.rs       module doc and public names
├─ bubbles.rs   group(): words in a picture → texts, on a speech bubble or not
├─ reader.rs    Reader: follows texts over time → View (subtitles, marks)
├─ narration.rs Narration: the Reader's part for text on the scene
├─ log.rs       Log: what was read and shown, one file per sitting
├─ session.rs   Session: a worker thread with a time limit, restarted when it fails
├─ game_text.rs GameText: loads a game's text, updates it, falls back to the previous copy
├─ script.rs    Script → Line → Sentence; loads script/lines.jsonl
├─ key.rs       text as the search compares it
├─ find.rs      Finder: a text → its place in the script
└─ translations.rs   Translations, LoadReport, HeroName, subtitle()
```

## From words to texts

`group(picture, lines)` puts the words that [OCR](ocr.md) found back together as
texts, and says which stand on a speech bubble. It goes by position, so bubbles may move
and several may be open.
"Height" is the height of a text row.

```mermaid
flowchart TD
  words["rows of words from OCR"] --> split["split a row at a gap<br/>wider than 1.5 heights"]
  split --> join["join a row to the one above:<br/>close under it, same left edge<br/>(off the paper also: same middle),<br/>unless the paper starts here"]
  join --> paper{"bright and even<br/>behind the words?"}
  paper -- "yes: a bubble" --> name["one row off the paper on its top<br/>edge is its speaker"]
  paper -- no --> scene["a text on the scene,<br/>never with a speaker"]
  name --> out["SeenBubble: area, speaker,<br/>text, on_paper"]
  scene --> out
```

- **A name can lose its big first letter in OCR** ("ook" for "Cook"), and what is
  left starts right over the text. The paper tells them apart: when the paper
  only starts with the lower row, the row above is a name.
- **Rows of one bubble** start at the same left edge. On paper they may differ by
  up to 1.5 heights, because OCR can lose the first letters of a row. Two rows
  that are both on paper are never a name and its text.
- **A speaker's name** starts between half a height right of the text's start and 5.5
  heights left of it, far left when a portrait stands between them.
- **Only text on paper has a speaker.** A row over other text is a menu's heading, or the
  first row of narration.
- **Rows of narration are centred**, so off the paper rows with the same middle (within half
  a height) belong together too. A speaker's name never joins the text over it.
- **`on_paper`** looks at the brightness behind the words: the middle value is at
  least 120 and the brightest tenth is at most 30 above it. On the saved
  pictures, bubble text has 143 to 204, names 82 to 99 and button hints 17 to 28.
- Text that is not on paper is still returned. The reader decides what to do with
  it.

## Following a bubble

`Reader::step(now, seen)` is called once per read, about four times a second. It first
hands the text to the [narration](#following-the-narration), which keeps what is its own.
The rest, dialogue and menus, is followed as described here. It
remembers the open bubbles, gives each a number, and returns a `View`: the
subtitles and marks to show **right now**. It has no clock of its own, so tests
control the time.

```mermaid
stateDiagram-v2
  [*] --> Typing: a new text appears
  Typing --> Typing: the text grew
  Typing --> Finished: same text in 2 reads<br/>(3 when under 12 letters)
  Finished --> Shown: found and translated
  Finished --> Marked: nothing to show after 1 s
  Marked --> Shown: a later read matches
  Shown --> Typing: the text grew,<br/>the subtitle stays 1 s, or longer<br/>if it is the same script line
  Marked --> Typing: the text grew
  Shown --> Leaving: missing in 2 reads
  Marked --> [*]: missing in 2 reads
  Leaving --> [*]: next subtitle ready,<br/>1 s at most
```

- **Same text** allows the few differences OCR makes between two reads of one
  still picture. **Grown** means the old text is the start of the new one.
- **Same bubble:** the same or a grown text in the same place, or the same text
  (6 letters or more) somewhere else, because bubbles move. If both names are
  known and clearly differ, it is another bubble.
- **One odd read changes nothing.** A flash or a garbled read is forgiven. The
  second one in a row closes the bubble, and what stands there now is a new one.
- **A line that loses its end keeps its subtitle.** OCR sometimes reads only the first
  words of a still text, for many reads. When a found line is followed, in the same place,
  by only its beginning (12 letters or more), the whole line counts as still there.
- **Very short text needs a third equal read:** a cut-off "No" can equal another
  short line.
- **Text that is not on paper** (menus, button hints, damage numbers) shows
  something only when it is a sure match of 12 letters or more. It never gets a
  mark.
- **No subtitle or mark stays more than a second after its English was last seen**, whether
  the bubble closed, reading failed for a while, or another text grew in its
  place ("No." and then "No, not before..."). While the rest of the *same script
  line* is being typed, the first part's subtitle stays.
- **`wrong_script`** turns on after 8 finished lines in a row that are not in the
  script: probably the game's other text mode. One match turns it off.

| Mark reason | Meaning |
|---|---|
| `not_found` | not in the script (the window shows nothing for it) |
| `unsure` | several places fit, with different Vietnamese |
| `not_translated` | found, but some sentence has no Vietnamese yet |

## Following the narration

Narration stands on the scene, and the scene may move or flash behind it. Two reads are
seldom the same, and some read nothing. So here the reads need not agree on the letters,
only on the **place in the script** (`narration.rs`).

```mermaid
flowchart TD
  text["a text"] --> paper{"on a bubble's paper?"}
  paper -- "yes, and it has a speaker or is not<br/>narration that is being followed" --> rest["left to the bubbles"]
  paper -- otherwise --> long{"12 letters or more?"}
  long -- yes --> plain{"find_plain: one place in the narration,<br/>at most 1 letter in 5 wrong,<br/>and dialogue does not fit better?"}
  long -- no --> scrap
  plain -- no --> scrap{"a scrap: 8 letters or more, exactly how<br/>the sentence just told, or the one<br/>after it, begins? (10 s at most)"}
  scrap -- no --> rest
  plain -- yes --> count["count this read<br/>for its sentences"]
  scrap -- yes --> count
  count --> two{"2 reads for<br/>a sentence?"}
  two -- no --> wait["wait for the next read"]
  two -- yes --> show["its Vietnamese, without a name"]
  show --> gone["gone after 2 s unread, or as soon as<br/>the next line is ready"]
```

- **Only `plain` lines of the script are narration** (see
  [the script file](#the-script-file)). There are few, so a loose search is safe there.
  Under 24 letters, where names of places and menu words are much alike, only one in ten
  and one more may be wrong. When two places with different words fit about as well,
  or a line of dialogue fits better, it is not narration. For a piece of a sentence it is
  enough that dialogue fits as well. The same words in two places are the
  next one after the last line found.
- **Sentences may come one after another or together.** All sentences of one line that
  are on the screen at once are one subtitle. One that has left the screen stays in it for 2
  seconds.
- **Scraps:** over a flashing picture OCR may get no more than the first two or three
  words. "Square Enix" on a title screen is as long, so a scrap is never searched for in
  the script. It counts only right after another sentence of the same line, and only as
  the exact beginning of what comes next. It may also keep the present subtitle. When
  both sentences begin like that, it counts for neither.
- **It stays for 2 seconds unread**, not one, because a flash can hide it that long. The next
  line of dialogue or narration takes its place as soon as it is ready.
- **A bright, even piece of scene looks like paper.** Narration that is already being
  followed stays narration there, as long as
  12 letters or more are read and no speaker's name stands over it. If it looks like paper from the start, it goes the way
  of a bubble, and still has no name.
- **It gets no mark** and does not count as an unknown line. Only narration that goes the
  way of a bubble can get one, when it has no Vietnamese yet.
- **The search near the last line** (below) goes on from narration once, when it is first
  believed. While it stays on the screen, or comes back after a flash, the dialogue decides.
- **Known gap:** a prompt centred close under narration ("Press a button") is joined to it. If
  it is long, the narration is no longer recognised.

## A session, and what happens when reading fails

`Session` is one sitting of Play. `read(picture)` hands the picture to a worker
thread that owns the OCR engine, waits for the words, and lets the `Reader` say
what to show. **It always answers within one second.**

```mermaid
sequenceDiagram
  participant W as window
  participant C as read_picture (command)
  participant S as Session
  participant T as worker thread (OCR)
  W->>C: grey bytes + width, height
  C->>S: read(picture)
  S->>T: picture
  alt an answer within 1 s
    T-->>S: bubbles
    S->>S: Reader::step
    S-->>W: Reading: view, ocr_ms
  else no answer, or an error
    S->>S: drop this worker, count a restart
    S-->>W: Reading: last view once, then nothing
    Note over T: a late answer has nowhere to go
  end
  W->>C: the next picture, copied only now
```

- **A new engine starts with the next picture.** After 3 failures in a row the
  user is told ("Reading the text stopped. Trying again.") and tries are 5
  seconds apart, because a hung thread cannot be stopped.
- **The subtitle survives one failure.** From the second one nothing is shown:
  nobody knows what is on the screen.
- **No English in Windows** is found when the session opens, before playing.
- A panic inside the engine is caught in development builds only. The release
  build ends the program on any panic, so this code must return errors.

### What was heard

`Reading.heard` lists the texts on the screen after each read, each with its bubble's
number, speaker, English, Vietnamese and `state`: `reading`, `found`, `not_found`, `unsure`,
`not_translated` or `off_paper` (finished, but neither dialogue nor narration). It comes from
`Reader::heard()` and is what the list beside the game shows. Text that is not on paper is in
it only when it is finished and has 12 letters or more, or is narration. Narration has no
speaker.

The game draws a name's big first letter over the bubble's edge, so OCR loses it
("wordsman"). `heard()` gives the script's name once the line is found; before that
`full_name` completes a name that lost up to 3 letters, when only one speaker fits. The log
keeps the name as OCR read it.

### The log

Every sitting of Play on a real game writes `logs/play-<time>.jsonl` in the app data
folder, to find out why a line got no subtitle or a wrong one (ADR-0033).

```mermaid
flowchart LR
  ocr["OCR + group()"] -- "everything read" --> log["play::Log"]
  reader["Reader"] -- "subtitles, marks" --> log
  fail["a failed read"] -- why --> log
  log --> same{"same as the<br/>row before?"}
  same -- no --> file["logs/play-….jsonl"]
  same -- yes --> nothing["no row"]
```

The first row names the game and when it began (milliseconds since 1970; the file name
has the same number). Then one row for each read that says something new:

| Field | Meaning |
|---|---|
| `at` | seconds since Play opened |
| `ocr_ms`, `picture` | how long the OCR took; the picture's width and height |
| `read` | every block of text seen: `speaker`, `text`, `on_paper`, `area` (left, top, right, bottom) |
| `shown` | the subtitles on the screen after this read |
| `marks` | finished lines without a subtitle: `reason` and the sentence `ids` they may be |
| `failed` | alone with `at`: a read without an answer, and why |

The newest 10 logs are kept. A log that cannot be written never stops Play. It holds
**game text**, so it stays on this computer. The fake game writes none.

**Commands** (`commands/play.rs`):

| Command | Sends | Returns |
|---|---|---|
| `check_play` | `game` | `PlayCheck`: counts, and a sentence for each problem found |
| `open_play` | `game`, `hero` (the player's name for the hero, or null) | the session's number |
| `update_game_text` | `game`, `source` (a folder) | `PlayCheck` after the update |
| `read_picture` | raw grey bytes; headers `session`, `width`, `height` | `Reading` |
| `close_play` | `session` | nothing |
| `open_fake_game` | `fault`: null, `no_english`, `slow`, `hang` or `error` | `{ session, lines }`: the session's number and the fake game's lines |

Every session has a number. `AppState::open_play` gives it out before it loads the
game's text, and closes the old session. If a newer open came while it was loading,
the newer one stays and this session is dropped. A read for an older number is refused ("Play is not
open.") and a close for an older number does nothing, so leaving Play and
opening it again at once is safe, whichever open finishes first.

`open_fake_game` exists in development builds only. It opens a session on
invented lines (`crates/blue-codex-core/fixtures/fake-game/`) with real Windows
OCR and one fault on purpose: `slow` adds 600 ms to every read; `hang` and
`error` strike once, on the tenth read.

`check_play` never fails because of the text or OCR: Play can start without
subtitles, so each problem has its own field. The hero's name is swapped only
when the game has a `hero_name` and the player's name differs from it.

## A game's text on disk, and updating it

```
games/<id>/
├─ script/lines.jsonl             the script in use
├─ translations/sentences.jsonl   the Vietnamese in use
├─ translations/speakers.json     the speakers' titles in Vietnamese (optional)
├─ translations/words.json        the game's own words, for lookup.md (optional)
├─ text.previous/                 the last good copy from before an update
├─ .text-copy/                    an update being checked (short-lived)
└─ .text-new/                     a checked update being moved in (short-lived)
```

`GameText::load` reads the current files. When they do not load, it uses
`text.previous/` and says why in `damaged`. Damaged means a broken row, a
missing or empty script, a broken `speakers.json`, or translations of which none match the
script. A broken `words.json` does not count: Play does not use it
([lookup](lookup.md#the-games-words) does). An update that brings a broken one is refused.

`GameText::update` takes new files from a folder that has the game's id as its
name. The library's "Add a game" refuses a game that is already there, so this
is how new translations reach the app.

```mermaid
flowchart TD
  pick["the folder the user picked"] --> right{"named like the game,<br/>has a script, is not the<br/>app's own copy?"}
  right -- no --> refuse["one sentence,<br/>nothing changed"]
  right -- yes --> copy["copy to .text-copy<br/>(no translations, speakers or words there?<br/>keep the present ones)"]
  copy --> loads{"does it load,<br/>also the words?"}
  loads -- no --> refuse
  loads -- yes --> ready["rename to .text-new"]
  ready --> move["file by file: current → text.previous,<br/>new → current"]
  move --> done["remove .text-new"]
```

If the app is closed during the moves, the next load or update finishes them.
Loads and updates take turns, so two of them never move the same files.

When the text in use is damaged and the previous copy is good, the damaged one is
deleted instead of moved, so the last good copy stays.

## The script file

`games/<id>/script/lines.jsonl` holds one script line per row, split into
sentences with fixed ids (ADR-0027). The format is in
[`tools/script/README.md`](../../../tools/script/README.md).

`Script::load(game folder)` reads all of it. It accepts files saved by Windows
tools (byte-order mark, CRLF, blank rows). A missing file, a damaged row, a
line with no sentences or an id used twice is an error in one sentence. Errors
name the row or the id and **never quote the script**, because it may be a
story spoiler.

A line with `"plain": true` (`Line::plain`) is narration: the game shows it on the scene,
without a bubble or a name. Its `speaker`, such as "Narration", is never shown.

## How text is compared

`key()` keeps only lower-case letters and digits. Spaces, commas, full stops
and quote marks are what OCR gets wrong most, so they do not count. Letters
that look alike (I, l, 1 and O, 0) count as the same one.
`speaker_key()` also drops a number such as `(1)`, which the script uses and
the game does not show.

## The search

`Finder::new(script)` prepares the script once. `find(bubble)` then searches
**all of it** every time, so a loaded save or a side story needs no special
handling.

```mermaid
flowchart TD
  text["bubble text → key"] --> none{"any letters?"}
  none -- no --> nf["NotFound"]
  none -- yes --> exact{"same letters<br/>somewhere?"}
  exact -- "yes: whole sentences<br/>before parts of one" --> doubt{"only other speakers say it,<br/>but the known one has<br/>something close?"}
  doubt -- yes --> unsure
  doubt -- no --> many
  exact -- no --> close{"fits with a few<br/>letters changed?"}
  close -- no --> reworded{"30 letters or more, and one place<br/>of this speaker fits with 1 letter in 6<br/>changed, far better than any other?"}
  reworded -- yes --> found
  reworded -- no --> nf
  close -- "yes: the best, and any<br/>one letter worse" --> many{"how many places?"}
  many -- one --> found["Found"]
  many -- several --> speaker["keep those by<br/>the same speaker"]
  speaker -- "one that fits as well<br/>as any left out" --> found
  speaker -- several --> near["keep those in the 5 lines<br/>after the last match"]
  near -- "one that fits as well<br/>as any left out" --> found
  near -- otherwise --> unsure["Unsure, with the candidates"]
```

- **Letters that may differ:** none under 6 letters, 1 from 6 to 11, then one
  in ten.
- **The game may word a line differently than the script** ("The soup boiled", where
  the script has "has gone and boiled"). When nothing else fits, text of 30 letters or more
  may have one letter in six different. The speaker must be known and be the one who says
  the line, and every other place in the script must be at least 6 letters worse
  ([ADR-0040](../../../docs/adr/0040-lines-the-game-words-differently.md)). The Vietnamese
  is that of the script's words.
- **Short text** (under 12 letters) must equal whole sentences. "No" is inside
  too many words.
- **Longer text** may be part of a sentence: the player pressed on early, or
  the game broke the bubble there. The match is still the whole sentence.
- **Which sentences a match covers:** those it shares at least half of the
  shorter side with.
- **One letter worse still counts as a candidate.** "I will now" and "I will
  not" are one misread letter apart, and the wrong one is worse than a mark.
- **A name without its first letter** counts as the one speaker it fits. If it fits
  two, or none, the speaker is unknown.
- **The speaker and the last match only choose between several candidates.**
  They never reject the only one, because the game may show another name than
  the script. They also never pick a place that fits worse than one they
  left out: the answer is then `Unsure`.
- **Narration has its own two searches**: `find_plain` (loose, only `plain` lines) and
  `begins` (is this scrap how that sentence begins?). See
  [Following the narration](#following-the-narration).
- **Another speaker's exact line is doubted** when the known speaker has a
  sentence that starts with this text, or is one letter away. "What" may be
  the start of "What do you want?", cut short by an early button press.

## The Vietnamese

`games/<id>/translations/sentences.jsonl` holds one row per translated
sentence, in any order:

```
{"id":"l0001.1","en":"Halt!","vi":"Đứng lại!"}
```

`en` repeats the script's English so a shifted file is caught.
`Translations::load` returns the translations and a `LoadReport`, which holds
counts and ids only, never text:

| Report | Meaning |
|---|---|
| `translated`, `missing` | sentences with and without Vietnamese |
| `refused` | entries left out: unknown or repeated id, blank Vietnamese, or English that is not the script's |
| `too_long` | loaded, but over 180 characters, about two subtitle rows |

No file yet is not an error: everything is missing. A damaged row is an error
that names the row.

`subtitle()` turns a search answer into what to show:

| Search answer | Subtitle |
|---|---|
| Found, all sentences translated | `Show`: the speaker ([below](#the-speakers-titles); empty for narration) and the Vietnamese, joined in order |
| Found, some sentence missing | `NotTranslated` with the missing ids. Half a bubble is never shown |
| Unsure, but every candidate gives the same speaker and Vietnamese | `Show`: the choice makes no difference |
| Unsure otherwise | `Unsure` with the candidate ids |
| NotFound | `NotFound` |

## The speakers' titles

`games/<id>/translations/speakers.json` gives the Vietnamese for speakers who go by a title
or a role ([ADR-0041](../../../docs/adr/0041-speakers-titles-in-vietnamese.md)):

```
{ "Head Cook": "Bếp trưởng", "Duke Arlen": "Công tước Arlen" }
```

- The key is the script's `speaker` without its number: "Guard (1)" and "Guard (2)" are
  both "Guard". `Translations::speaker` looks it up.
- **A speaker who is not in the file keeps the script's name.** So personal names are left
  out, and stay as the game shows them.
- The subtitle and the list beside the game both use it. The search does not: it compares
  the English name.
- The file is optional. A broken one counts as a damaged text.

## The hero's name

Some games let the player rename the hero. `HeroName { script, yours }` puts
the player's name in place of the script's, as whole words: in the English
before searching (`Finder::with_hero`), and in the speaker and the Vietnamese
when shown. `script` comes from `hero_name` in the game's `game.json`; asking
the player for `yours` comes with the Play page.

## How well it works

There are four tests, each for another part of the way:

| Test | Real | Made up | Run it |
|---|---|---|---|
| Whole script | the script and the search | the words OCR returns | below |
| Saved pictures | the game's pictures, Windows OCR, grouping, the search | nothing, but only 5 still pictures | below |
| Real logs | what OCR read in real sittings, the script, the reader, time | the Vietnamese | below |
| The fake game | video, copying, Windows OCR, the reader, time | the game and its lines | [play (frontend)](../../../frontend/docs/modules/play.md) |

### Real logs

`tests/replay_log.rs` plays the [logs](#the-log) of real sittings again through the reader
and prints when each subtitle would show now, as times and sentence ids only. It is how a
change to the reader is tried on what OCR really returned from the moving game.
2026-12-28, before the rule for scraps: the narration of the opening was found, except one
sentence that was read only in scraps, and nothing wrong was shown.

```
BLUE_CODEX_LOGS=<logs folder> cargo test --release --manifest-path backend/Cargo.toml -p blue-codex-core --test replay_log -- --ignored --nocapture
```

In PowerShell, set the folder first: `$env:BLUE_CODEX_LOGS = "<logs folder>"`. Logs up to
version 0.2.0 took the first row of narration for a name; the test puts it back.

### Saved pictures

`tests/saved_pictures.rs` reads five still pictures of the real game and one
bright picture without text (`data/mockups/play-frames/`, personal), and compares
the sentences it finds with `expected.json` there, written by hand. 2026-12-22:
**6 of 6 bubbles right, each with its speaker, 0 wrong**, and nothing found in
button hints or the bright picture. It prints ids and counts only.

```
cargo test --release --manifest-path backend/Cargo.toml -p blue-codex-core --test saved_pictures -- --ignored --nocapture
```

### The whole script

`tests/whole_script.rs` looks up **every** possible bubble of the real script:
each sentence, and each run of two or three neighbours. "Damaged" text has the
slips OCR makes (lost spaces, swapped marks, look-alike letters), the same on
every run. Final Fantasy Tactics, 2026-12-29:

| Situation | Text | Speaker | Last match | Right | Unsure | Not found | Wrong |
|---|---|---|---|---|---|---|---|
| clean | as written | known | the line before | 99.5 % | 58 | 0 | 0 |
| ocr | damaged | known | the line before | 99.3 % | 59 | 26 | 0 |
| cold | damaged | unknown | none | 92.0 % | 944 | 26 | 0 |
| jump | damaged | known | far away, as after loading a save | 95.0 % | 581 | 26 | 0 |
| early | cut at a random word | known | the line before | 66.3 % | 597 | 3,226 | 150 (1.3 %) |
| reworded | two neighbouring words left out | known | the line before | 77.8 % | 7 | 1,810 | 2 |

12,196 bubbles each (11,784 for early, which skips single words; 8,189 for reworded, which
needs 8 words). A search took 2.0 ms on average and 27 ms at most (release build).

- **The damage is made up and light:** about one letter in a hundred, one space
  in 15 and one comma or full stop in four. Real play may differ.
- **early** is the player pressing on before the line finishes. A short start
  such as "No" can equal another short line by the same speaker; the search
  alone cannot tell. The reader asks for a third equal read of short text, which
  helps only while the bubble is still open.
- **reworded** was 55.3 % right before ADR-0040. Its two wrong answers are lines that
  equal another line once the words are gone.
- **Lines that are not in the script:** a second test looks every bubble up in the script
  without its own line. 68 of 12,196 are found somewhere else, nearly all because the
  script has a line that differs by a few letters (61 before ADR-0040).
- **Not covered here:** bubbles that break in the middle of a sentence, a
  renamed hero and the Vietnamese itself are tested on invented lines only.

The test fails if clean, ocr, cold or jump ever match a wrong place, if clean
or ocr fall under 99 % right, if early is wrong more than 1.5 % of the time, if
reworded is under 75 % right or over 0.1 % wrong, if over 1 % of the lines that are not
there are found, or if a search takes 50 ms. It needs the personal script, so it is ignored by default, and it prints **counts
and sentence ids only**. It takes about a minute:

```
cargo test --release --manifest-path backend/Cargo.toml -p blue-codex-core --test whole_script -- --ignored --nocapture --test-threads=1
```
