# Setup — the program that installs the app (backend)

## Overview

`Blue-Codex-Setup.exe` is what people download the first time: one window in the app's look,
around the standard installer that Tauri made ([ADR-0035](../../../docs/adr/0035-our-own-setup-window.md)).
It is a second program in the app crate, `src/setup/main.rs`, built only with the feature
`setup`. The screen is [frontend, Setup](../../../frontend/docs/modules/setup.md).

```mermaid
flowchart LR
  t["tauri build"] --> i["Tauri's installer<br/>(the app inside)"]
  i -- "build.rs copies it in" --> s["blue-codex-setup<br/>(+ the frontend)"]
  s --> d["Blue-Codex-Setup.exe<br/>downloaded once"]
  i --> u["blue-codex-update_….exe<br/>used by the app's own updates"]
```

```mermaid
sequenceDiagram
  participant P as SetupPage.svelte
  participant M as setup/main.rs
  participant I as Tauri's installer
  P->>M: install
  M->>I: written to a temporary folder, run with /S (silent)
  I-->>M: exit code
  M-->>P: done, or why not
  P->>M: open_app
  M->>M: asks Windows where the app is, starts it, ends
```

## Notes

- **Its two commands,** `install` and `open_app`, exist only in this program. The app has neither.
- **`build.rs` puts the installer in,** from the path in `BLUE_CODEX_INSTALLER`. Without that variable
  (tests, clippy) the program still builds and says that it has nothing to install.
- **The window is made in code:** the windows in `tauri.conf.json` are the app's, so they are cleared.
  Its browser files go to `%TEMP%\blue-codex-setup`, so they never mix with the app's.
- **Without WebView2** no window can be drawn, so the installer runs with its own plain pages.
- **Building it:** `node tools/release/release.mjs setup`, after `npm run build`.
