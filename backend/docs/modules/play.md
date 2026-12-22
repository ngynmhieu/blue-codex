# Play — from a speech bubble to its Vietnamese (backend)

## Overview

Given the English text read from a speech bubble, this module finds it in the
game's script and returns the stored Vietnamese. It knows nothing about the capture card, OCR or the window:
those are later steps of Play (ADR-0022, ADR-0023). Nothing in the app calls
it yet.

```mermaid
flowchart LR
  tool["tools/script/split_script.py<br/>run once"] --> lines["script/lines.jsonl"]
  lines --> script["play::Script"]
  script --> finder["play::Finder"]
  bubble["bubble text, speaker,<br/>last line found"] --> finder
  finder --> answer["Found, Unsure or NotFound"]
  vi["translations/sentences.jsonl"] --> tr["play::Translations"]
  answer --> sub["subtitle()"]
  tr --> sub
  sub --> out["speaker + Vietnamese,<br/>or the reason for a mark"]
```

## Structure

```
backend/crates/blue-codex-core/src/play/
├─ mod.rs       module doc and public names
├─ script.rs    Script → Line → Sentence; loads script/lines.jsonl
├─ key.rs       text as the search compares it
├─ find.rs      Finder: a bubble's text → its place in the script
└─ translations.rs   Translations, LoadReport, HeroName, subtitle()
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
| Found, all sentences translated | `Show`: the speaker (without a script number such as "(1)") and the Vietnamese, joined in order |
| Found, some sentence missing | `NotTranslated` with the missing ids. Half a bubble is never shown |
| Unsure, but every candidate gives the same speaker and Vietnamese | `Show`: the choice makes no difference |
| Unsure otherwise | `Unsure` with the candidate ids |
| NotFound | `NotFound` |

## The hero's name

Some games let the player rename the hero. `HeroName { script, yours }` puts
the player's name in place of the script's, as whole words: in the English
before searching (`Finder::with_hero`), and in the speaker and the Vietnamese
when shown. `script` comes from `hero_name` in the game's `game.json`; asking
the player for `yours` comes with the Play page.

## How well it works

`tests/whole_script.rs` looks up **every** possible bubble of the real script:
each sentence, and each run of two or three neighbours. "Damaged" text has the
slips OCR makes (lost spaces, swapped marks, look-alike letters), the same on
every run. Final Fantasy Tactics, 2026-12-22:

| Situation | Text | Speaker | Last match | Right | Unsure | Not found | Wrong |
|---|---|---|---|---|---|---|---|
| clean | as written | known | the line before | 99.5 % | 57 | 0 | 0 |
| ocr | damaged | known | the line before | 99.1 % | 60 | 43 | 0 |
| cold | damaged | unknown | none | 91.8 % | 941 | 43 | 0 |
| jump | damaged | known | far away, as after loading a save | 94.7 % | 586 | 43 | 1 |

11,936 bubbles each. A search took 2 ms on average and 21 ms at most (release
build). The damage is made up, not measured from the capture card, so real play
may differ.

The test fails if clean, ocr or cold ever match a wrong place, if clean or ocr
fall under 99 % right, or if a search takes 50 ms. `jump` is only reported. It
needs the personal script, so it is ignored by default, and it prints **counts
and sentence ids only**. It takes about half a minute:

```
cargo test --release --manifest-path backend/Cargo.toml -p blue-codex-core --test whole_script -- --ignored --nocapture
```
