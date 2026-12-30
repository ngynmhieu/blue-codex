# Brief tools

A game's **Brief** is its preparation notes for the translator, as an interpreter
would prepare before a job (ADR-0019): the **Cast** (who's who, and how each
character addresses each other one), the **Glossary** (one fixed Vietnamese
rendering per term or idiom) and the **Story** (every scene in order, with a
"story so far" per chapter). It is personal data derived from the game script,
so it lives under `data/games/<game>/` (gitignored) and is never committed.

## Files of a Brief

```
data/games/<game>/
├─ game.json                 card (what the game is) + register (pronoun and tone rules);
│                            optional hero_name: the hero's name in the script, if players can change it;
│                            optional opening_line: one sentence for the Library's opening pages
└─ knowledge/
   ├─ characters.json        Cast: description, arc notes, forms of address
   ├─ terms.json             Glossary: { en, vi, kind, note? }
   ├─ summaries.json         Story: chapters → story_so_far + scenes { id, title, summary }
   └─ examples.json          optional style examples: { en, vi, note? } from other script lines
```

`game.json`'s `source_document` names the script it was written from (a path
from the repo root, under `data/source/`).

**`opening_line`** is the id of one sentence in `translations/sentences.jsonl`, written as text:
`"opening_line": "l0001.1"`. The Library's book will show that sentence on its opening pages, in English
and Vietnamese, with the game's title. Choose it by hand, from the beginning of the story, so that
it gives nothing away. With several games, the one with the oldest `created` day wins (`YYYY-MM-DD`). An id that is not
there, or has no Vietnamese, shows nothing.

```mermaid
flowchart LR
  script["script<br/>data/source/…"] --> claude["Claude reads it all"]
  claude --> game["game.json<br/>card + register"]
  claude --> cast["characters.json<br/>Cast"]
  claude --> terms["terms.json<br/>Glossary"]
  claude --> story["summaries.json<br/>Story, scene ids in play order"]
  game & cast & terms & story --> app["copied to the app data folder<br/>→ Library → the game's page"]
```

**How time works.** Scene ids in `summaries.json` give the story order. A
character's `arc` note or `addresses` entry with `"since": "<scene id>"` takes
effect from that scene on. A later address entry for the same listener
replaces the earlier one (Delita → Ramza: `tớ/cậu`, then `ta/cậu` from
`c1-partings`). So the translator of a line only learns what the story has
shown so far.

**Where the Brief is used.** The Library shows it read-only (see
`backend/docs/modules/library.md`). In Phase 2 the app's agent server hands
each scene's slice of it to the agent that translates the script: the
speakers' forms of address as of that scene, the terms in those lines, and
the story so far (ADR-0020).

## Put a Brief in the app

Open the Library and click the **Add a game** card, then pick the game's
folder (for example `data\games\fft`). The folder needs a `game.json`, and
its name becomes the game's id (lower-case letters, digits, `-` or `_`). The
app copies it into `games\<id>\` in the app data folder (ADR-0026) and
refuses, with a sentence, a folder without `game.json`, a bad name, or an id
that is already in the library: it never overwrites a game.

To **update** a Brief that is already in the app, the card cannot be used
(it would refuse the existing id). Replace the files by hand, **from a
PowerShell opened from the Start menu** (a shell inside the Claude app writes
into its own redirected AppData instead):

```
Copy-Item -Recurse -Force data\games\fft\* "$env:APPDATA\dev.hieu.bluecodex\games\fft"
```

Then reopen the game's page. Keep the game's `cover.bin` and `cover.json`:
the command above does not touch them.

**Covers are not part of the Brief files.** A game's cover is set in the app
(the game's page, Notes, Set cover: drop a poster, crop, adjust, Save), which writes
`cover.bin` and `cover.json` into the game's folder in the app data folder.
Do not write them by hand or copy a poster in, and leave them alone when you
update a Brief (the Brief files are `game.json` and `knowledge/`). The poster
itself is never kept, only a small greyscale map of it.
