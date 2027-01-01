# Script tool

Play finds the English it reads, speech bubbles and narration, in the game's script.
`split_script.py` prepares that script: it turns the wiki text into one plain file,
sentence by sentence, because a bubble often shows only part of a long line (ADR-0027).

```mermaid
flowchart LR
  wiki["wiki script<br/>data/source/…"] --> tool["split_script.py<br/>run once"]
  tool --> lines["data/games/&lt;game&gt;/script/lines.jsonl<br/>the master copy from now on"]
  wiki -- "--add: only the lines<br/>it does not have yet" --> lines
  lines --> app["copied to the app data folder"]
```

## Run it (once per game)

```
python tools/script/split_script.py data/source/fft-script.wikitext data/games/fft/script/lines.jsonl
```

It prints how many lines and sentences it wrote, and the row numbers of bold
rows it skipped. Those should be headings, notes, or lines with only stage
directions or `...`; a real line among them means the wiki text has a shape the
tool does not know. It **refuses to overwrite**
an existing file: translations point at the sentence ids, and new ids would
break them. After the first run, edit `lines.jsonl` itself, not the wiki text.

### Adding what an older file does not have

```
python tools/script/split_script.py --add data/source/fft-script.wikitext data/games/fft/script/lines.jsonl
```

For a file from before the tool knew a kind of line, such as centred narration. It puts the
missing lines in their places and marks narration as `plain`. **Every id and word that is
there stays**, also sentences split by hand, so the translations still fit. A new line is
named after the line before it: `l0003n1`, then `l0003n2`, with sentences `l0003n1.1` and so
on (a higher number if that id is taken). It prints how many lines it added; a second run
normally adds none, but may when the script repeats the same few lines many times. Look at the added lines:
a line whose words were changed by hand counts as missing, and is added again.

The new sentences have no Vietnamese yet. Until they do, Play lists them as "No translation yet".

Speakers who go by a title can have a Vietnamese one, in an optional
`translations/speakers.json` beside the sentences
([format](../../backend/docs/modules/play.md#the-speakers-titles), ADR-0041).

## The game's words

The script has no skills, items or menus. Their Vietnamese goes into an optional
`translations/words.json` beside the sentences, and is used when the player drags over such a
text in Play ([how](../../backend/docs/modules/lookup.md#the-games-words), ADR-0044):

```json
[{ "en": "Iron Spoon", "vi": "Thìa sắt", "kind": "item" }]
```

- List names that a small model gets wrong: skills, items, equipment, jobs, states, the
  names of a character's values (Speed), menus. Descriptions are not needed, the model does
  those. Marks without a word of three letters, such as HP, are never looked up;
  only OK, Yes, No, On and Off are, and the app knows those itself.
- Write `en` as the game writes it, with its capitals, in the singular; a plural
  with -s is found too. Use the same Vietnamese as the Brief
  and the subtitles. `kind` is a note for people.
- It reaches the app with "Update the game's text" on the game's page, under Notes, like the
  translations.

## The file

UTF-8, one JSON object per script line, in script order:

```
{"id":"l0001","speaker":"Guard (1)","scene":"The Gate","sentences":[{"id":"l0001.1","en":"Halt!"},{"id":"l0001.2","en":"Who goes there?"}]}
```

- **A script line** is `'''Name''': words`. The scene is the latest `====`
  heading. Everything else in the wiki text is skipped.
- **Narration** has `"plain":true` after the scene: text that the game shows on the scene, without
  a bubble or a name (ADR-0036). It is a line named `On-screen`, or centred text, a `<div` right
  under a name with no words of its own. In centred text every paragraph is a sentence,
  and so is every row that does not begin with a small letter, with or without a full stop.
  If the next line or scene comes before its `</div>`, it is skipped and its row number printed.
- **Removed:** wiki and HTML markup, comments, and stage directions in round
  brackets, which the game does not show.
- **A sentence ends** at `.`, `!`, `?` or `…` when a capital letter, a digit or
  an opening quote follows. `Wait... no.` stays one sentence.
- **`...` alone** is joined to the sentence next to it. A line with no words
  is left out.

## Splitting a sentence by hand

If the game breaks a bubble inside a sentence, split that sentence in
`lines.jsonl`: replace `l0001.2` with `l0001.2a` and `l0001.2b`, in order, and
do the same in the translations. Never change or reuse another id.

## Put it in the app

It is personal data, like the Brief: never commit it. Copy the game's folder
with the PowerShell step in [`tools/brief/README.md`](../brief/README.md),
which copies `script/` and `translations/` too. For a game that is already in
the app, use "Update the game's text" on the game's page (Notes) and pick this folder: it
checks the files first and keeps the old ones as a previous copy.

## Tests

```
python -m unittest discover -s tools/script
```
