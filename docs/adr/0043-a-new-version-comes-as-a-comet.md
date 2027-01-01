# ADR-0043: A new version comes as a comet, and installs when the Library shows it

- **Status:** Accepted. Supersedes ADR-0037, amends ADR-0034
- **Date:** 2026-12-30
- **Deciders:** Hieu (chose the comet and its steps from mockups); Claude (the details)

## Context

The gold ribbon of [ADR-0037](0037-the-update-is-a-ribbon-on-the-book.md) lay on the open book,
which [ADR-0042](0042-the-library-shows-one-game.md) takes away. Downloading and installing were
one command, so pressing Update and then opening a game would close the app during play.

## Decision

- **A gold comet crosses the Library's sky** with the version's number in its tail, and Update
  and Later under it. Gold runs along the tail with the download. Later leaves a small gold star
  that brings it back.
- **Downloading and installing are two commands.** `download_update` downloads and checks the
  signature; the downloaded pair is kept in the app, apart from what a later check finds.
  `install_update` installs it.
- **The app installs only while the Library shows.** When the download is there, the comet says
  "Opening again", flies off, and then the app closes and opens again. Someone who opened a game
  meanwhile plays on.
- **The running download belongs to the app,** not to the page (`update/progress.svelte.ts`).
- **The update module still draws on its own layer;** the Library only has a place for it.

## Alternatives considered

- **Keep one command and block the other pages during a download:** the wait would be forced on
  the player.
- **Install when the app is next closed:** the Tauri updater starts an installer that closes the
  app; holding it until exit would need a path of our own.

## Consequences

- A downloaded installer is held in memory until it is installed or the app closes.
- The download has its own, long time limit; the check keeps its short one.
