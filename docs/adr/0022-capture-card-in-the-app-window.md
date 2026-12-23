# ADR-0022: Play shows the capture card in the app window, with subtitles over the picture

- **Status:** Accepted. Supersedes ADR-0013. Amended by ADR-0027 (the search covers the whole script) , ADR-0028 (the whole picture is read, not one box) and ADR-0029 (how the window opens and recovers the card)
- **Date:** 2026-12-11
- **Deciders:** Hieu (capture card instead of phone photos; the game is shown inside Blue Codex; subtitles over the picture); Claude (how the window opens the card)

## Context

Phase 1 planned phone photos of the TV, sent over Wi-Fi (ADR-0013). Hieu now
has a USB capture card (UGREEN 25854) between the Switch dock and the PC. A
throwaway test page in the app showed that:

- the app window (WebView2) can open the card like a webcam: 1920×1080 at 60
  fps, with the card's sound;
- the app adds about 11 ms of delay on top of the card's own;
- cutting out the dialogue-box area of a frame takes 4–5 ms.

Only one program can open the card at a time, so Blue Codex and OBS cannot
both show it.

## Decision

- **Blue Codex is the screen.** The Play page opens the capture card by name
  in the window and shows its picture and sound, replacing OBS.
- **Scaling for a larger monitor:** Fit, Sharp (GPU upscale plus sharpen) and
  Pixel 1:1. 1080p is both the Switch's docked output and the card's best USB
  mode.
- **The Vietnamese appears as a subtitle over the picture.**
- **Reading the line:**
  1. Watch the dialogue-box area several times a second.
  2. When it stops changing (the line has finished typing), read it with OCR
     (ADR-0023).
  3. Match it against the script near the last matched line.
  4. Show the stored translation (ADR-0020).
  5. If no line matches, show the English with a mark and queue the line for
     the agent.
- Play shows its own timings (cut, OCR, match) so the delay is measured
  during real play.

## Alternatives considered

- **Keep OBS for the picture**, with Blue Codex as a transparent overlay
  window, or reading OBS's Virtual Camera. That means two programs to run and
  line up, and an overlay window to keep in place.
- **Open the card from Rust (Media Foundation) and stream frames to the
  window.** Heavier and slower than letting WebView2 decode the video on the
  GPU, and the card can only have one owner.
- **Phone photos** (ADR-0013). Superseded: the live feed is clean (no glare
  or skew) and needs no action from the player.

## Consequences

- The phone page, the LAN server and pairing are no longer planned.
- The window needs camera access. The first open must pick the card by its
  name, because device names stay hidden until access is granted (the test
  page first opened the webcam).
- Sending cut-outs from the window to Rust is one command per settled line,
  not per frame.
