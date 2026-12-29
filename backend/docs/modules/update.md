# Update — a newer version of the app (backend)

## Overview

Asks GitHub whether a newer version is out, and installs it when the player says so
([ADR-0034](../../../docs/adr/0034-updates-from-github-releases.md)). It is all in the app crate,
`commands/update.rs`: the work is done by Tauri's updater plugin, so the core crate has
nothing of it. How a version gets to GitHub: [tools/release](../../../tools/release/README.md).

```mermaid
sequenceDiagram
  participant U as UpdateRibbon.svelte
  participant C as commands/update.rs
  participant P as tauri-plugin-updater
  participant G as GitHub Releases
  U->>C: check_update
  C->>P: check (15 s at most)
  P->>G: latest.json
  G-->>U: version and notes, or nothing newer
  U->>C: install_update (the seal is pressed)
  C->>P: download_and_install
  P->>G: the installer
  P-->>U: percent, through a channel
  P->>P: signature and version right?
  P->>P: start the installer, close the app
  Note over U,P: the installer opens the new version
```

## Notes

- **The version found is kept** in `Found` (Tauri's managed state), so installing takes exactly
  what was offered.
- **A development build never finds one** (`check_update` answers nothing), or it would
  install the released app over your work.
- **The settings** are in `tauri.conf.json` under `plugins.updater`: where `latest.json` is, the
  public key, and that the signature must carry the version.
- **The installer** runs without any window (`installMode: quiet`): the app closes and opens again.
  It installs for this Windows user, so it needs no administrator. It is Tauri's own, not our
  [setup window](setup.md).
- **The games, translations and settings are not touched.** They are in the app data folder, not
  beside the program.
