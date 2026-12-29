# ADR-0036: Narration is its own kind of text, believed when reads agree on the place

- **Status:** Accepted. Amends ADR-0028
- **Date:** 2026-12-28
- **Deciders:** Hieu (dialogue and narration get Vietnamese, menus nothing); Claude (the details)

## Context

Play knew one kind of text: a speech bubble with a speaker. The story is also told in text
that stands on the scene itself, with no bubble and no name: a poem, a narrator, a title.
The logs of the first sittings showed three problems:

- Its first row was taken for a speaker's name: many wrong names, and texts without a start.
- The picture behind it moves and flashes. Two reads are seldom the same, so "the same text
  in two reads" (ADR-0028) seldom came true.
- The script file did not have it: the wiki sets it as centred text, which the splitter skipped.

## Decision

- **Only text on a bubble's paper has a speaker.** Off the paper, centred rows are one text.
- **The script says what is narration:** a line with `"plain": true`. The splitter reads
  centred text, and `--add` puts it into an existing file without changing an id.
- **Narration is believed when two reads agree on the place in the script**, whatever their
  letters. One letter in five may be wrong (fewer in short text), but only `plain` lines
  are searched this way, and a line of dialogue that fits better (for a piece of a
  sentence: as well) wins.
- **A scrap of 8 letters or more counts only as the exact beginning** of the sentence just
  told or of the next one, within 10 seconds. Nowhere else.
- **It has no name and no mark** (unless it looks like a bubble from the start), and may go unread for 2 seconds instead of one.

## Alternatives considered

- **Loosen the search for everything.** Dialogue has thousands of short lines that differ by
  a letter or two. A wrong line is worse than none.
- **Search for shorter texts, from 10 letters.** "Square Enix" on the title screen has ten,
  and so do many menu words. What came just before is a much better guard than length.
- **Clean the picture before OCR.** More work for every picture, and the place in the script
  already makes up for bad letters.
- **A language model that translates what was read.** It would translate the misread letters,
  and the app has no translation model (ADR-0020).

## Consequences

- A game's script needs its narration, marked `plain`, and its Vietnamese. Without them
  Play works as before and narration gets nothing.
- Narration whose first sentence is only read in scraps is still missed.
- A menu that repeats narration word for word would show its Vietnamese.
