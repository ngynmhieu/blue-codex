# Update — a newer version of the app (frontend)

## Overview

When a newer version is out, a **gold ribbon** lies on the right page of the Library's open book.
The new version's number is written down it, and a dark **wax seal** with an arrow closes it.
Press the seal to update: it is pressed in, the number becomes the download's percentage, and the
gold runs down the ribbon with it. **Later**, beside it, pulls the ribbon back until only its tip
shows at the page's edge; the tip brings it back. It is nowhere else, so it never comes up during
Play. Why a ribbon: [ADR-0037](../../../docs/adr/0037-the-update-is-a-ribbon-on-the-book.md). The
Rust side, and what installing does: [backend, Update](../../../backend/docs/modules/update.md).

```
modules/update/
├─ api.ts      checkUpdate, installUpdate
├─ offer.ts    when to ask GitHub, and which version was put off
├─ index.ts    public API (api.ts only)
├─ widgets/    ribbon.ts: the drawing of the ribbon, its seal and its number
└─ pages/      UpdateRibbon: the route `/` hands it to the Library as `notice`
```

```mermaid
stateDiagram-v2
  [*] --> nothing
  nothing --> ribbon: a newer version
  nothing --> tip: a newer version, put off before
  ribbon --> tip: Later
  tip --> ribbon: click the tip
  ribbon --> downloading: press the seal
  downloading --> installing: 100%
  installing --> [*]: the app closes and opens again
  downloading --> failed
  installing --> failed
  failed --> downloading: press the seal
  failed --> tip: Later
```

A failed update is the ribbon as before, with the reason in a line under the book.

## How the ribbon lies on the book

The Library knows nothing about updates. `UpdateRibbon` stands right under the opening image and
lays a transparent `DitherCanvas` over it, of the same height (440 px) and with the same cells, so
the two pictures look like one.

```mermaid
flowchart LR
  O["offer.ts<br/>newerVersion, isPostponed"] --> U["UpdateRibbon<br/>offered, later or working"]
  I["installUpdate<br/>percent"] --> U
  U -->|"number or percent"| W["writeDown<br/>the letters, once per text"]
  U -->|"tip, gold, pointed, pressed"| R["ribbon()<br/>the scene"]
  W --> R
  P["pageTop<br/>the paper's top edge"] --> R
  R --> C["DitherCanvas over the hero"]
  U -->|"shown"| L["route /: goldLine = false<br/>the book's gold line turns to ink"]
```

- **It follows the paper:** the ribbon starts at the page's top edge (`pageTop`) and nothing of it
  stands above the book. The seal does not lean with the page.
- **Real buttons** lie over the drawing, with names for a screen reader; the canvas itself takes no
  pointer, so the hero's Lantern still works around them. The download is a `progressbar`.
- **Its place** is `MIDDLE` across the right page, both in the drawing and in the CSS. In the
  smallest window it covers the ends of the page's lines.
- **Motion:** it slides out and back, the seal dips when it is pressed, and a gloss runs down it
  every 6 seconds. Under reduced motion it only changes from one state to the next.

## Notes

- **It asks when the Library opens,** once, and again after 6 hours. Without internet it says
  nothing and asks again the next time the Library opens.
- **Later** lasts until the app is opened again, for that version only.
- **What is new** (the version's part of `CHANGELOG.md`) comes with the answer, but the Library
  does not show it: few words, by choice. It is on the release's page on GitHub.
- **To see it in development** you need a pretend answer to `check_update`: a development build
  never finds a new version.
