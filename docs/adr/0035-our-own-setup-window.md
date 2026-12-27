# ADR-0035: Our own setup window around the standard installer

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Hieu (wants the installer in our own style; chose the codex that opens, seen close up); Claude (how it is built)

## Context

Tauri makes a standard Windows installer (NSIS): grey pages and a Next button. It works well,
also for updates, but looks nothing like Blue Codex. Hieu wants it to feel like the app, as
Spotify's or Discord's does.

## Decision

- **A small program of our own is what people download** (`Blue-Codex-Setup.exe`). It has one window
  with one word to press, and the codex opens while the app is installed.
- **It does not install anything itself.** Tauri's installer is inside it and runs silently, so
  shortcuts, uninstalling and closing a running app stay as they were tested by many.
- **Updates do not go through it.** They use Tauri's installer directly, now without any window
  (`installMode: quiet`): the app closes and opens again. A fault in our window cannot break them.
- **It lives in the app crate** as a second program, behind the feature `setup`, and its screen
  is the route `/setup` of the same frontend. So it has the real art and fonts, with no second
  Tauri project.
- **No percentage is shown.** The silent installer does not report any, and we do not invent one:
  the book waits, nearly open, until the installer is done.

## Alternatives considered

- **Our pictures on the standard pages:** little work, but still a grey Windows form.
- **An installer written by ourselves:** shortcuts, uninstalling and updates would all be ours to
  get right, for the same look.

## Consequences

- A release builds two programs, so it takes some minutes longer.
- The setup needs WebView2 to draw. Without it (rare on Windows 11), the standard installer
  opens with its own pages and installs WebView2 too.
- The "unknown publisher" warning of Windows stays, as in ADR-0034.
