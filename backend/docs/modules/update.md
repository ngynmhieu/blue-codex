# Update — a newer version of the app (backend)

## Overview

Asks GitHub whether a newer version is out, downloads it when the player says so, and installs it
when the Library shows again
([ADR-0034](../../../docs/adr/0034-updates-from-github-releases.md),
[ADR-0043](../../../docs/adr/0043-a-new-version-comes-as-a-comet.md)). It is all in the app crate,
`commands/update.rs`: the work is done by Tauri's updater plugin, so the core crate has nothing of
it. How a version gets to GitHub: [tools/release](../../../tools/release/README.md).

```mermaid
sequenceDiagram
  participant U as UpdateComet.svelte
  participant C as commands/update.rs
  participant P as tauri-plugin-updater
  participant G as GitHub Releases
  U->>C: check_update
  C->>P: check (15 s at most)
  P->>G: latest.json
  G-->>U: version and notes, or nothing newer
  U->>C: download_update (Update is pressed)
  C->>P: download (30 min at most, 60 s without a byte)
  P->>G: the installer
  P-->>U: percent, through a channel
  P->>P: signature and version right?
  C->>C: keep update + installer in Ready
  U->>C: install_update (the Library shows, the comet has flown)
  C->>P: install
  P->>P: start the installer, close the app
  Note over U,P: the installer opens the new version
```

## Notes

- **Two kept things** (Tauri's managed state): `Found`, what the last check found, which
  `download_update` downloads; and `Ready`, the downloaded update with its installer's bytes,
  which `install_update` installs. A later check never touches `Ready`. Without it,
  `install_update` answers "There is no new version."
- **The download has its own time limit.** The plugin would give it the 15 s of the check, so
  `download_update` sets 30 minutes. A line that brings nothing for 60 s has died: the download
  fails then, and the comet offers **Try again**.
- **A development build never finds one** (`check_update` answers nothing), or it would
  install the released app over your work.
- **The settings** are in `tauri.conf.json` under `plugins.updater`: where `latest.json` is, the
  public key, and that the signature must carry the version.
- **The installer** runs without any window (`installMode: quiet`): the app closes and opens again.
  It installs for this Windows user, so it needs no administrator. It is Tauri's own, not our
  [setup window](setup.md).
- **The games, translations and settings are not touched.** They are in the app data folder, not
  beside the program.
