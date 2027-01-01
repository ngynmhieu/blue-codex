# Update — a newer version of the app (frontend)

## Overview

When a newer version is out, a **gold comet** crosses the Library's sky. The new version's number
is written in its tail, with **Update** and **Later** under it. The comet or Update starts the
download: the number becomes the percentage and gold runs along the tail. When it is there, the
comet says "Opening again", flies off to the right, and the app closes and opens again. **Later**
leaves a small gold star that brings it back. It is nowhere else, so it never comes up during
Play; someone who opens a game during the download plays on, and the app installs when the Library
shows again. Why: [ADR-0043](../../../docs/adr/0043-a-new-version-comes-as-a-comet.md). The Rust
side, and what installing does: [backend, Update](../../../backend/docs/modules/update.md).

```
modules/update/
├─ api.ts              checkUpdate, downloadUpdate, installUpdate
├─ offer.ts            when to ask GitHub, and which version was put off
├─ progress.svelte.ts  the one running update of the app: version, step, percent, problem
├─ index.ts            public API (api.ts only)
├─ widgets/            comet.ts: the drawing; figures.ts: the number's figures in dots
└─ pages/              UpdateComet: the route `/` hands it to the Library as `notice`
```

## The states

```mermaid
stateDiagram-v2
  [*] --> nothing
  nothing --> offered: a newer version
  nothing --> star: a newer version, put off before
  offered --> star: Later
  star --> offered: click the star
  offered --> loading: comet or Update
  loading --> opening: downloaded and signed right
  loading --> failed
  opening --> flying: after 1.3 s
  flying --> installing: after 1.7 s
  installing --> [*]: the app closes and opens again
  installing --> failed
  failed --> loading: comet or Try again
  failed --> star: Later (forgets the download)
```

A failure says "It did not work", with the reason in its tooltip. Under reduced motion the comet
stands still, and after "Opening again" it is simply gone instead of flying.

## Who keeps what

```mermaid
flowchart LR
  O["offer.ts<br/>newerVersion, isPostponed"] --> U["UpdateComet<br/>offered, star, timers"]
  P["progress.svelte.ts<br/>running"] --> U
  U -- "start, install, forget" --> P
  P -- "downloadUpdate, installUpdate" --> R[Rust]
  S["nightStage<br/>same cells as the night"] --> U
  U -- "look: state, text, gold, pointed" --> C["cometScene"]
  C --> D["transparent DitherCanvas<br/>over the night"]
```

- **The download outlives the page.** `running` is one state for the whole app, so leaving the
  Library does not stop it, and coming back shows it without asking GitHub again.
- **Installing needs the Library.** The two timers (saying so, flying) live in `UpdateComet`;
  leaving the page stops them, so nothing is installed elsewhere. They stop at the click, not
  when the next page is there: the route passes `leaving` while a navigation runs. They also wait while a game is
  being added (`shared/work.svelte.ts`), so closing never cuts a copy off.

## The drawing

`cometScene(stage, look, now)` fills one buffer of the whole grid when a frame's first cell is
asked for; cells without the comet are transparent. A round gold head stands at the stage's
`head`; the tail goes up to the left, its rows ending at different places, with a wave running
along it. The number's figures (`figures.ts`) are night dots on gold just behind the head; a long
number gets a longer solid stretch. The download's gold runs down the tail. `now` keeps what eases
from frame to frame (the gold, how much of the comet shows, the pointed-at swell, the star).

Real buttons lie over the drawing, with names for a screen reader: the head ("Update to version
X"), Update or Try again, Later, and the star ("Show version X again"). The download is a
`progressbar`. The words are centred under the head, end 20 px before the picture, are a polite
live region, and are marked `data-quiet` so no star stands behind them. When a button goes away
the keyboard moves on: Later → star, star → comet, Update → progress, failure → comet.

## Notes

- **It asks when the Library opens,** once, and again after 6 hours. Without internet it says
  nothing and asks again the next time the Library opens.
- **Later** lasts until the app is opened again, for that version only.
- **What is new** (the version's part of `CHANGELOG.md`) comes with the answer, but the Library
  does not show it: few words, by choice. It is on the release's page on GitHub.
- **To see it in development** you need a pretend answer to `check_update`: a development build
  never finds a new version.
