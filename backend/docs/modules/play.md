# Play — from a speech bubble to its Vietnamese (backend)

## Overview

Given the English text read from a speech bubble, this module finds it in the
game's script. It knows nothing about the capture card, OCR or the window:
those are later steps of Play (ADR-0022, ADR-0023). Nothing in the app calls
it yet.

```mermaid
flowchart LR
  tool["tools/script/split_script.py<br/>run once"] --> lines["script/lines.jsonl"]
  lines --> script["play::Script"]
  script --> finder["play::Finder"]
  bubble["bubble text, speaker,<br/>last line found"] --> finder
  finder --> answer["Found, Unsure or NotFound"]
```

## Structure

```
backend/crates/blue-codex-core/src/play/
├─ mod.rs       module doc and public names
├─ script.rs    Script → Line → Sentence; loads script/lines.jsonl
├─ key.rs       text as the search compares it
└─ find.rs      Finder: a bubble's text → its place in the script
```

## The script file

`games/<id>/script/lines.jsonl` holds one script line per row, split into
sentences with fixed ids (ADR-0027). The format is in
[`tools/script/README.md`](../../../tools/script/README.md).

`Script::load(game folder)` reads all of it. It accepts files saved by Windows
tools (byte-order mark, CRLF, blank rows). A missing file, a damaged row, a
line with no sentences or an id used twice is an error in one sentence. Errors
name the row or the id and **never quote the script**, because it may be a
story spoiler.

## How text is compared

`key()` keeps only lower-case letters and digits. Spaces, commas, full stops
and quote marks are what OCR gets wrong most, so they do not count.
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
  exact -- "yes: whole sentences<br/>before parts of one" --> many
  exact -- no --> close{"fits with a few<br/>letters changed?"}
  close -- no --> nf
  close -- "yes: the best, and any<br/>one letter worse" --> many{"how many places?"}
  many -- one --> found["Found"]
  many -- several --> speaker["keep those by<br/>the same speaker"]
  speaker -- one --> found
  speaker -- several --> near["keep those in the 5 lines<br/>after the last match"]
  near -- one --> found
  near -- "none or several" --> unsure["Unsure, with the candidates"]
```

- **Letters that may differ:** none under 6 letters, 1 from 6 to 11, then one
  in ten.
- **Short text** (under 12 letters) must equal whole sentences. "No" is inside
  too many words.
- **Longer text** may be part of a sentence: the player pressed on early, or
  the game broke the bubble there. The match is still the whole sentence.
- **Which sentences a match covers:** those it shares at least half of the
  shorter side with.
- **One letter worse still counts as a candidate.** "I will now" and "I will
  not" are one misread letter apart, and the wrong one is worse than a mark.
- **The speaker and the last match only choose between several candidates.**
  They never reject the only one, because the game may show another name than
  the script.
