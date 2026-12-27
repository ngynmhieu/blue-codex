# Update — a newer version of the app (frontend)

## Overview

A quiet line in the Library, between the opening image and the shelf, when a newer version is
out: "Version 0.2.0 is ready", what is new in it, and **Update** or **Later**. It is nowhere else, so
it never comes up during Play. The Rust side, and what installing does:
[backend, Update](../../../backend/docs/modules/update.md).

```
modules/update/
├─ api.ts      checkUpdate, installUpdate
├─ offer.ts    when to ask GitHub, and what was put off
├─ index.ts    public API (api.ts only)
└─ pages/      UpdateLine: the route `/` hands it to the Library as `notice`
```

```mermaid
stateDiagram-v2
  [*] --> nothing
  nothing --> offered: a newer version
  offered --> nothing: Later
  offered --> downloading: Update
  downloading --> installing: 100%
  installing --> [*]: the app closes and opens again
  downloading --> failed
  installing --> failed
  failed --> downloading: Try again
  failed --> nothing: Later
```

## Notes

- **It asks when the Library opens,** once, and again after 6 hours. Without internet it says
  nothing and asks again the next time the Library opens.
- **Later** lasts until the app is opened again, for that version only.
- **What is new** is the version's part of `CHANGELOG.md`, one line for each point.
