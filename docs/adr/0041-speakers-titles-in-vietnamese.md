# ADR-0041: Speakers' titles are shown in Vietnamese, their names are not

- **Status:** Accepted
- **Date:** 2026-12-29
- **Deciders:** Hieu (wants titles translated and names kept); Claude (the file)

## Context

The gold name before a subtitle came straight from the script, so a Vietnamese line stood
under an English title such as "Head Cook" or "Duke Arlen". The dialogue itself already
uses fixed Vietnamese words for these titles.

## Decision

- Each game may have `translations/speakers.json`: the script's speaker and the
  Vietnamese to show, one entry for each title or role.
- Whoever is not in it keeps the script's name. Personal names, alone or after a title,
  stay as they are.
- "Update the game's text" brings the file along with the translations.

## Alternatives considered

- **Translate title words by rule** ("Duke" → "Công tước"). Word order and roles such as
  "Second Voice" need a person's choice, and the list is short.
- **The Vietnamese name in every row of the script.** The script file is never changed
  once it is made (ADR-0027), and the same name would stand there many times.

## Consequences

- A new game shows English titles until it has this file.
- The words must agree with the Glossary of the game's Brief; nothing checks that.
