# ADR-0033: Play writes a log of what it reads, and unknown lines say nothing on the screen

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Hieu (asked for the log, and to be rid of the two messages); Claude (the details)

## Context

In the first sitting with the real game, "Not in the script" and "These lines are not in
this game's text" stood over the picture. They were in the way, and they did not say what
the app had read, so nobody could tell why the lines were not found.

## Decision

- **Every sitting on a real game writes a log:** all text the OCR saw, and the subtitles and
  marks that followed. It is always on, because a problem is only known afterwards.
- **One JSON row per change**, in `logs/` in the app data folder. A still picture adds
  nothing. The newest 10 files are kept.
- **Rust writes it, in the session,** where the words and the answer are both known.
- **The last few lines also show live** beside the game, where they cover nothing, in a
  panel with its own button (Hieu: they are not a setting).
- **Both messages are gone from the screen.** The reader still counts unknown lines; the
  fake game's checks use that.

## Alternatives considered

- **A switch in the settings:** it would be off when it is needed.
- **Saving the pictures too:** much bigger, and the words answer most questions.

## Consequences

- The logs hold game text: personal data, never committed or sent anywhere by the app.
- A game with the wrong script is silent. The log shows it.
