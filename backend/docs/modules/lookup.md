# Lookup — text outside the script (backend)

## Overview

The player drags over a part of the picture, and this module gives the Vietnamese of the
words in it: names of skills and items, descriptions, help texts. It is for everything the
script does not have; the story belongs to [play](play.md), and the two do not know each
other. Why a small model is good enough here:
[ADR-0044](../../../docs/adr/0044-a-small-model-for-text-outside-the-script.md). The drag
itself: [frontend, Translate an area](../../../frontend/docs/modules/play.md#translate-an-area).

```mermaid
flowchart TD
  cut["a grey cut-out of the picture,<br/>and the area in it"] --> read["ocr: Windows reads the words"]
  read --> rows["rows.rs: words → rows → texts<br/>(numbers and short marks left out)"]
  rows --> none{"any text left?"}
  none -- "no, first time: once more<br/>at twice the size" --> read
  none -- "no, second time" --> empty["nothing to translate"]
  none -- yes --> whole{"is the text one of<br/>the game's words?"}
  whole -- yes --> out["Vietnamese"]
  whole -- no --> kept{"answered before?<br/>lookups.json"}
  kept -- yes --> out
  kept -- no --> model["the model, told which of the<br/>game's words are in the text"]
  model -- "kept for next time" --> out
```

## Structure

```
backend/crates/blue-codex-core/src/lookup/
├─ mod.rs      read(): a picture → texts. answer(): texts → Vietnamese. The Translator interface
├─ rows.rs     which words make one text
├─ words.rs    the game's own words: words.json and the Brief's terms
├─ kept.rs     the model's answers from before
└─ ollama.rs   TranslateGemma through Ollama on this PC
```

The command is in `blue-codex-app/src/commands/lookup.rs`.

## From words to texts

Windows gives words with their places. `rows.rs` decides what is translated together, because
half a sentence cannot be translated and a list must stay a list.

- A word counts when its middle is inside the area. Words are still read with a little picture
  around them, since Windows reads them better so.
- A wide gap in a row (1.5 times its height) starts another column.
- A row goes on with the text above it when it stands right under it, is about as high, lines
  up at the left, the middle or the right, the text above has no end mark, **and** either the
  row begins with a small letter (or with a number, under four words or more), or the row above is a long one (six words or more) that fills
  the paragraph. So names under each other stay apart.
- A short row over a description is its **heading**.
- Each text also gets `capital`, how high its capital letters are, so the window can show the
  Vietnamese as large. A word's box fits its own letters ("on" is lower than "On", "Up" reaches
  under the line), so each word is corrected for that, and the middle value counts.
- Left out: numbers, and marks without a word of three letters, such as "HP" or "Lv. 6". The
  model only makes things up for those. The [menu words](#the-games-words) stay.

## The game's words

`games/<id>/translations/words.json`, optional, written ahead of time
([how](../../../tools/script/README.md#the-games-words)):

```json
[{ "en": "Iron Spoon", "vi": "Thìa sắt", "kind": "item" }]
```

`kind` is only for the person who reads the file. The Brief's terms are added; where both have
a word, the list wins. They are used in two ways:

- **The whole text is a word:** its Vietnamese is the answer, in any capitals.
- **Words inside a longer text** are told to the model ("Use these words: …"), at most 12. They
  count only with their own capitals, so a skill called "Steel" has nothing to do with a blade
  of steel. Of two that overlap the longer one counts.

**Menu words** are built in for every game (`MENU` in `words.rs`), since the model guesses badly
when such a short word stands alone: OK → Đồng ý, Yes → Có, No → Không, On → Bật, Off → Tắt. They
count only as the whole text, in any capitals, also after a button's letter ("A OK"), and
with a zero for the O: Windows reads "OK" alone as "0K". The game's own list wins over them.

A damaged file is as good as none while playing. "Update the game's text" refuses it, like the
other files ([play](play.md)).

## Answers from before

`games/<id>/lookups.json` keeps each answer with its English, the model's name and the words
the model was told. When the model or those words change, the text is translated again. The
file is written to the side and renamed. If it is missing, damaged or cannot be written, the
only loss is time. If it cannot be read just now, nothing is saved, so what is in it stays. It can be deleted at any moment.

## The model

`ollama.rs` sends one request to Ollama at `127.0.0.1:11434` for each text that is not known,
top to bottom.

```mermaid
sequenceDiagram
  participant W as Window
  participant C as translate_area
  participant O as Ollama
  W->>C: cut-out and area
  C->>O: first unknown text
  O-->>C: Vietnamese
  C->>O: next unknown text
  W->>C: cancel_lookup, or a new area
  Note over C,O: within 50 ms the connection is closed,<br/>and Ollama stops too
  C-->>W: what there is so far (nobody looks at it)
```

- **Only the last area counts.** `AppState::ask` numbers the calls. While it waits, a request
  looks every 50 ms whether its number is still the newest.
- **Play is not held up:** the translator has its own lock, and OCR gets its own engine on its
  own thread. A reader that hangs is left behind after 3 seconds.
- Ollama keeps the model loaded for 5 minutes after the last text, then frees the graphics card.
- What was found before a problem is still shown, with the problem's sentence under it:

| What is wrong | The sentence begins with |
|---|---|
| Windows does not read the picture in 3 s | The text could not be read in time |
| Windows cannot read, for example without English | the sentence of [ocr](ocr.md) |
| Nothing answers at the address (2 s) | The translator is not running. Start Ollama |
| Ollama does not have the model | The translation model is not on this PC yet |
| No answer in 90 s | The translator did not answer in time |
| Anything else that goes wrong with Ollama | The translator did not work: … |

When the reading itself fails there is only the sentence, because no text was found yet.

## Checked on real pictures

`tests/menu_pictures.rs` looks up 13 areas on still pictures of menus of five games and is
ignored by default, because the pictures are private:

```
cargo test --manifest-path backend/Cargo.toml -p blue-codex-core --test menu_pictures -- --ignored --nocapture
```

With `SHOW=1` it also asks the real model and prints everything. On 2027-01-01 the texts of all
13 areas were grouped right, with at most three wrong letters in a text. Reading took 2 to
31 ms, a name about 0.1 s, a long paragraph about 1 s, and loading the model about 3 s (78 s the first time after its
download).
