# ADR-0029: The window owns the capture card, and sound is opened apart from the picture

- **Status:** Accepted. Fills in and amends ADR-0022
- **Date:** 2026-12-23
- **Deciders:** Hieu (approved the Play design and this plan); Claude (the details)

## Context

ADR-0022 decided that the app window opens the capture card. A play session
lasts hours, so the card will be unplugged, taken by OBS or put to sleep. On
Hieu's PC (2026-12-23) a webcam by the same maker is connected too: the card is
`UGREEN 25854`, the webcam `UGREEN Camera 4K`, and one of the microphones also
has "UGREEN" in its name.

## Decision

- **The window opens, watches and reopens the card** (`card.ts`). Rust never
  touches it; it only gets grey pictures to read. A reading fault cannot stop the
  picture, and a card fault does not close the reading session.
- **The card is known by its name** (`25854`, `capture` or `hdmi`, and not
  `camera` or `webcam`), or by the user's last choice. When that leaves none or
  several, the user picks from a list. There is no default device, so the webcam
  is never shown.
- **Sound is opened by itself**, after the picture. Losing it, or having none,
  never touches the picture. It must belong to the card: a microphone is never
  used instead.
- **The app answers Windows' web view when it asks for camera and microphone**
  (`on_permission_request` in `lib.rs`). Without that, a question would pop up
  over the page. Windows' own privacy settings still apply.
- **Every attempt has a number.** What an older attempt still brings is closed at
  once, so quick unplugging never leaves two pictures open.
- **The choice, volume and hero names live in the window's local storage**, not in
  a file: device ids mean nothing outside this window.

## Alternatives considered

- **Open the card in Rust** (Media Foundation) and send pictures to the window:
  every 1080p60 picture would have to cross into the web view, while the window
  already shows it with about 11 ms of delay.
- **One request for picture and sound together:** simpler, but a missing or busy
  sound device would then also cost the picture.
- **Match "UGREEN":** also matches the webcam.

## Consequences

- Names are hidden until the window has been allowed to use a camera, so the first
  start of each run may open some camera for a moment. Its picture is never shown.
- Another capture card with an unusual name has to be picked once from the list.
- Anything the page loads could use the camera without a question. The app loads
  only its own files, so this is acceptable; keep it that way.
