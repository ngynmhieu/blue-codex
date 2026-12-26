# ADR-0030: A game's page starts Play, and asks only what it cannot know

- **Status:** Accepted. Replaces the setup screen of the Play design (2026-12-22)
- **Date:** 2026-12-26
- **Deciders:** Hieu (asked for it, chose the mockup); Claude (the details)

## Context

Hieu opened a game in the Library, then had to press **Play** in the title bar, pick
the same game again, look over a form and press **Start**. Nothing said which game
the Play tab meant. In almost every case the form was already right.

## Decision

- **Play is a button on the game's page.** It goes straight to the picture, and
  Leave comes back to that page. The Play tab and the setup screen are gone; the
  title bar has no sections. A door on the cover, and the brand, lead to the Library:
  the brand alone was not found.
- **What the setup showed is two quiet lines beside the button:** whether the
  Vietnamese is ready, and which card is used. Changing
  them belongs to the Play screen, where the effect can be seen (ADR-0032). A panel
  under the button and names that turn in place were tried and turned down by Hieu.
- **It asks only when it must:** which device is the card, when that is not clear;
  and the hero's name, once per game, when Play is pressed the first time and there
  are translations that use it.
- **Trouble is said before playing.** No Vietnamese yet, a damaged script, no card.
  Only a missing card stops Play.
- **The two modules meet in the route.** `routes/games/[id]` puts Play's
  `PlayEntry` into the Library's `GamePage` as a snippet. The Library knows nothing
  about cards, and neither module imports the other's screens. The choices reach the
  Play page through Play's own settings, not through the address.
- **A page does not turn a camera on.** The web view shows neither names nor ids of
  devices until the app has used a camera. Until then the game's page trusts the card
  used before and says its name; pressing Play looks for real, and if the
  card is not there the page says so instead of leaving.

## Alternatives considered

- **Keep the setup, with the game already chosen:** still a stop on the way that
  nearly always says what is already known.
- **Play on the Library's cards:** one click less, but no place to say that the
  Vietnamese is missing, and a card would hold two buttons.
- **Let the Library import a Play component through `index.ts`:** Play already uses
  the Library's folder picker, so the two would depend on each other.

## Consequences

- Playing without any game is no longer possible. It was only useful for testing the
  card, and a game without a script does the same.
- `/play/<id>` opened before a card was ever chosen goes back to the game's page.
