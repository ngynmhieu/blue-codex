# ADR-0027: Translations are stored per sentence, and every search covers the whole script

- **Status:** Accepted. Amends ADR-0016, ADR-0020 and ADR-0022; amended by ADR-0040
- **Date:** 2026-12-22
- **Deciders:** Hieu (approved the Play design); Claude (file format and search rules, from measurements)

## Context

ADR-0016 and ADR-0020 store and check one translation per script line, and
ADR-0022 looks for a line near the last matched one. Real frames of Final
Fantasy Tactics and a count over its script showed that neither holds:

- A speech bubble often shows only some sentences of a long script line. With
  one translation per line, a bubble would show the whole speech, including
  what has not been said yet.
- Script order is not play order. A loaded save or a side story moves the
  player far from the last matched line.
- The script is small (2,349 lines, 6,071 sentences), so searching all of it
  costs little.
- Repeats are mostly short replies. With the speaker's name and the previous
  line known, 99.5 % of 11,976 possible bubbles pointed at one place, and none
  at a wrong one (clean text).

## Decision

- **The sentence is the unit.** Each has a fixed id and its own Vietnamese. A
  bubble matches one or more neighbouring sentences of one line.
- **Plain files for now**, in the game's folder: `script/lines.jsonl` and
  `translations/sentences.jsonl`. The script file is made once by
  `tools/script/split_script.py`, so the app never reads wiki text.
- **Every translation carries its English.** On loading, an entry whose
  English is not the script's sentence is refused, so a shifted file gives a
  missing subtitle, never a wrong one.
- **Every search covers the whole script.** The speaker, then the few lines
  after the last match, only choose between several candidates. They never
  rule out the only one, nor pick one that fits worse than another.
- **Not sure is an answer.** If candidates remain and their Vietnamese
  differs, Play shows a mark, not a guess.

## Alternatives considered

- **Vietnamese per script line.** A bubble often shows part of a line.
- **Vietnamese per bubble.** The game's bubble breaks are not known ahead.
- **Cutting a line's Vietnamese during play.** Its sentences need not follow
  the English one for one.
- **Searching only near the last match.** Fails after a loaded save, a side
  story or one wrong match.
- **SQLite now.** Nothing in the app writes translations yet. It returns with
  the agent server (ADR-0021).

## Consequences

- The translator must keep sentence order, or mark where sentences merge. It
  still sees the whole line and scene.
- Sentence ids must never change once translations exist, so the script tool
  refuses to overwrite its output.
- Checks on a submitted batch (ADR-0020) become per sentence.
- Repeated short replies met without a speaker or previous line can stay
  unsure.
