# Script tool

Play finds each speech bubble in the game's script. `split_script.py` prepares
that script: it turns the wiki text into one plain file, sentence by sentence,
because a bubble often shows only part of a long line (ADR-0027).

```mermaid
flowchart LR
  wiki["wiki script<br/>data/source/…"] --> tool["split_script.py<br/>run once"]
  tool --> lines["data/games/&lt;game&gt;/script/lines.jsonl<br/>the master copy from now on"]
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

## The file

UTF-8, one JSON object per script line, in script order:

```
{"id":"l0001","speaker":"Guard (1)","scene":"The Gate","sentences":[{"id":"l0001.1","en":"Halt!"},{"id":"l0001.2","en":"Who goes there?"}]}
```

- **A script line** is `'''Name''': words`. The scene is the latest `====`
  heading. Everything else in the wiki text is skipped.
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
the app, use "Update the game's text" on the Play page and pick this folder: it
checks the files first and keeps the old ones as a previous copy.

## Tests

```
python -m unittest discover -s tools/script
```
