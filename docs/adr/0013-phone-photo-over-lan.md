# ADR-0013: Phase 1 input is a phone photo over the home LAN

- **Status:** Superseded by ADR-0022 (capture card in the app window); never built
- **Date:** 2026-12-06
- **Deciders:** Hieu (input method), Claude (server and pairing)

## Context

The game runs on a Nintendo Switch on a TV. The PC needs to see the
dialogue box. A capture card costs money and needs the dock.

## Decision

- During play, the user opens a light web page on the phone and takes a
  photo with `<input type="file" accept="image/*" capture="environment">`,
  which opens the camera without HTTPS and without saving to the gallery.
- An Axum server inside the backend serves the page on the LAN only. The PC
  shows a QR code with the address and a pairing code; the phone stores a
  token in a cookie; requests without it are refused.
- No native mobile app.

## Alternatives considered

- **Capture card** — clean frames and real time; Phase 2.
- **Switch screenshots exported to the PC** — too slow during play; a later
  adapter.

## Consequences

- Photos of a TV are skewed and glare-prone: preprocessing and fuzzy matching
  must tolerate rough OCR.
- Target: matched lines in under 8 s, 18 of 20 captures matched.
