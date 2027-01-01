# ADR-0044: A small model on the PC translates text outside the script, on demand

- **Status:** Accepted. Amends ADR-0020
- **Date:** 2027-01-01
- **Deciders:** Hieu (the drag over the picture, a free and small model, from Google and not a Chinese one; "it just simply to translate the description, that I understand what it means"); Claude (the rest)

## Context

The script has the story. Menus, skills, items and help texts are not in it, so they never
get a subtitle. [ADR-0020](0020-agent-translates-no-translation-model.md) took the model out
of the app because it was not good enough for dialogue: forms of address, jokes, who speaks to
whom. A description of a skill has none of that, and here a rough translation at once is worth
more than a fine one later.

## Decision

- **The player drags the mouse over the text** and its Vietnamese stands there, on the held
  picture. Nothing is translated unless asked for, so the model is never busy during play.
- **TranslateGemma 4B** (Google, free, 3.3 GB) through **Ollama**, which the player installs.
  The app talks to it on this PC only (`127.0.0.1:11434`). Without it everything else works,
  and the drag says what is missing.
- **The game's own words come first:** `translations/words.json`, written ahead by the agent,
  then the Brief's terms. A name in that list never goes to the model, and a longer text goes
  with the names it contains.
- **Answers are kept** in the game's folder (`lookups.json`), so a text is translated once.
- **Dialogue and narration stay as they are.** The model never writes a subtitle.
- **Its own core module, `lookup`,** which does not know Play. The model is behind the
  interface `Translator`.
- **No new dependency.** The request is one HTTP/1.0 exchange, written by hand in about 40
  lines, because closing the connection at any moment is how a translation is cancelled.

## Alternatives considered

- **TranslateGemma 12B**, the winner of the old blind test: about 8 GB instead of 3.3, slower, and not
  noticeably better for descriptions.
- **The cloud:** costs money for each text and sends the game's picture or words away.
- **Bundling the model and its server, as before ADR-0020:** the app had to start, watch and
  update them. Ollama does that, and unloads the model when it is not used.
- **Translating whatever is on the screen all the time:** covers the game and keeps the
  graphics card busy.

## Consequences

- One more thing to install for those who want it. The very first text after the download
  took 78 seconds, which is why the limit is 90. The first one after a pause takes about 4
  seconds while the model loads, later ones 0.2 to 1 second.
- The model can be wrong, most of all with a name alone. The remedy is the word list.
- The English still has to be read by Windows OCR, which misses letters drawn on a busy
  picture.
