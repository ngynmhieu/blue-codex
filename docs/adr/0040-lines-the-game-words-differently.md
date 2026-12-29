# ADR-0040: A long line may be worded a little differently than the script

- **Status:** Accepted. Amends the search rules of ADR-0027
- **Date:** 2026-12-29
- **Deciders:** Hieu (reported a line without its translation); Claude (the limits, from measurements)

## Context

The script comes from a wiki, and the game does not always say it word for word. One line
of real play left out two words that the script has. OCR read it perfectly, but 7 of its
57 letters differed and the search allows one in ten, so the line got no subtitle.

## Decision

When the usual search finds nothing, a text of **30 letters or more** may have **one letter
in six** different, if:

- the speaker's name was read, and is the one who says that line in the script;
- every other place in the whole script is **at least 6 letters worse**.

The subtitle is the Vietnamese of the script's words.

## Alternatives considered

- **Allow more differences everywhere.** Short lines and lines of unknown speakers are too
  much alike; a wrong subtitle is worse than none.
- **Correct the script by hand.** Right for that one line, but the others are only found by
  playing past them.

## Consequences

- With two neighbouring words left out, 77.8 % of the script's bubbles of 8 words or more
  are found, up from 55.3 %, with no new wrong answers.
- A line that the script does not have at all is a little more likely to be taken for a
  similar one by the same speaker: 68 of 12,196 instead of 61.
- Short lines that are worded differently still get no subtitle.
