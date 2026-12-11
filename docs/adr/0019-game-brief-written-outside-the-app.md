# ADR-0019: A game's Brief is written outside the app for now, and Hieu may correct it

- **Status:** Accepted; amended by ADR-0020 (the agent also translates; there is no local translator, and the test fixture script is gone)
- **Date:** 2026-12-09
- **Deciders:** Hieu (the flagship model writes the Brief, the local translator only translates, he corrects it himself); Claude (file format, scene-keyed changes, fixture script)

## Context

The first blind translator test ran with almost no context. Forms of address,
story and examples were empty on all 30 lines, and only 8 lines had terms.
All three models guessed: special names came out under several different
renderings, forms of address changed from line to line, and idioms were
translated word for word. The context fields exist in the translate prompt;
nothing filled them.

The spec's answer is Prepare (ADR-0014): the local builder model reads the
script and builds the knowledge, with no review step. Building and judging
that pipeline is a large project. Hieu would rather have the flagship model,
Claude, prepare a detailed Brief once, and correct it himself where he
disagrees. The local translator then only has to translate fast with it.

## Decision

- **The Brief** is the name for a game's preparation notes, as an
  interpreter's brief. It has three parts, stored as files in the game's
  folder (`knowledge/`, the layout of ADR-0016):
  - **Cast** (`characters.json`): who each character is, what the story has
    revealed about them by a given scene, and the Vietnamese forms of address
    each one uses toward each other one, which can change at a given scene.
  - **Glossary** (`terms.json`): one fixed Vietnamese rendering per term,
    including idioms rendered by meaning.
  - **Story** (`summaries.json`): every scene in play order with a short
    summary, and a "story so far" at the start of each chapter.
  - **Style examples** (`examples.json`, optional, added 2026-12-09): a few
    other script lines with a natural Vietnamese rendering, translating the
    meaning rather than the words. They are never the line being translated.
    Hieu's corrections (ADR-0015) join them later.
  - Also `game.json`, which holds the game card and the register (pronoun and
    tone rules).
- **For FFT, Claude writes the Brief** from the whole script, in a session,
  not inside the app. Hieu checks it and edits the files where he disagrees.
  An optional correction by Hieu is allowed; a required review step is still
  not.
- **Changes are keyed by scene.** An address or a revealed fact takes effect
  from a scene id on, so a translator never sees later events (and the Brief
  works for lines anywhere in the story).
- **The translator test uses the Brief** through `tools/brief/apply-brief.mjs`.
  It fills each fixture line's context with what the translator would get at
  that scene. The second run is compared with the first, no-Brief run.
- The automatic Prepare of ADR-0014 stays the plan for other games. When it is
  built, it writes the same files, and it may call the Claude API as the Brief
  writer (an OpenAI-compatible or Claude endpoint is already allowed, ADR-0004).

## Alternatives considered

- **Build Prepare first and let Qwen write the Brief.** This is the spec's
  plan, but it is weeks of work before any translation improves, and a 16k
  local model reads the script in pieces.
- **Let a background review revise the Brief as lines are translated.**
  Hieu dropped this: he would rather correct it himself.
- **Hieu writes the Brief by hand.** This costs him an evening, and a
  flagship model can draft it from the whole script in one pass.

## Consequences

- Translation quality now depends on the Brief, so the test measures each
  model with the context it will really get.
- The Brief holds spoilers in its arc notes and later summaries. The
  translator only ever sees the part up to the current scene.
- The Brief is personal data derived from the game script, so it lives under
  `data/` (gitignored) and is never committed (ADR-0009).
- The app shows a Brief read-only (Library → Open Brief) once its folder is
  copied to `games/<id>/` in the app data folder; editing it in the app comes
  later.
- ADR-0014's "no review step" is relaxed to "no *required* review step".
