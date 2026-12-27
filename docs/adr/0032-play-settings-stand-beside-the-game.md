# ADR-0032: Play's settings stand beside the game, and count at once

- **Status:** Accepted. Fills in ADR-0030
- **Date:** 2026-12-26
- **Deciders:** Hieu (chose the place, the sidebar and the three buttons from drafts); Claude (the details)

## Context

ADR-0030 took the choice of card and sound off the way to the game. On the game's page
a form, a panel under the button and names that turn in place were all turned down.
You also cannot judge a card or a sound there: nothing plays yet.

## Decision

- **The settings open on the Play screen, and the game steps aside.** The picture
  shrinks to the left and the panel stands beside it, so nothing covers the game or
  its subtitles. The game, its sound and the reading go on.
- **Every change counts at once.** You see and hear it, so there is no Save.
- **Another sound does not touch the picture** (`Card.listen`); another card opens the
  picture again.
- **Another name for the hero opens a new reading session**, because Rust puts the name
  into the translations when a session opens. Rust keeps only the newest session.
- **The stage carries the changes out and the page saves them.** The fake game uses the
  same stage and saves none, so testing never replaces the real card.
- **Three small dithered pictures are the buttons:** a door, a gear and a screen that act
  out what they do. Their words show only when pointed at. Volume and mute moved into
  the settings; M still mutes.

## Alternatives considered

- **A drop-down or a panel over the game:** covers the picture, which comes first.
- **A settings screen of its own:** you would leave the game to hear a sound.

## Consequences

- What the app reads (ADR-0033) has a second panel of the same kind; one is open at a time.
- In a small window the picture gets small while the settings are open (they take
  at most half the width).
- Lines on the screen when the name changes are read again.
