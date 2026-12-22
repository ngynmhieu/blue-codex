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
```

## Structure

```
backend/crates/blue-codex-core/src/play/
├─ mod.rs       module doc and public names
├─ script.rs    Script → Line → Sentence; loads script/lines.jsonl
└─ key.rs       text as the search compares it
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
