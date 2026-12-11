# ADR-0023: OCR with the Windows built-in engine first, behind a swappable engine

- **Status:** Accepted (planned, Phase 2)
- **Date:** 2026-12-11
- **Deciders:** Claude (builder's call, from research and a timing test), approved by Hieu with the Phase 2 proposal

## Context

Play has to read the English line in the dialogue box (ADR-0022). The OCR
text is only used to find the line in the script; the Vietnamese always
comes from the stored translation. So the OCR needs to be fast and close
enough, not perfect. It should run on the CPU and need no large download.

Options looked at on 2026-12-11:

- **Windows OCR** (`Windows.Media.Ocr`, built into Windows, reachable from
  Rust through the `windows` crate). On this PC, on a 1080p test frame drawn
  to look like a game dialogue box, it read the box exactly in about 8 ms.
- **PaddleOCR v5/v6 via ONNX** (the Rust crate `oar-ocr`): stronger on
  stylised text, about 0.1 s per small image (published figures), CPU.
- **Vision-model OCR** (PaddleOCR-VL, Qwen-VL): GPU, seconds per image, large
  download.
- **Tesseract**: known to be weak on game fonts.

## Decision

- Start with **Windows OCR**.
- Put it behind a small OCR-engine interface in the core, so **PaddleOCR
  (ONNX)** can be swapped in if Windows OCR misreads FFT's own font.

## Alternatives considered

- **PaddleOCR from the start.** More robust, but it needs model files and an
  ONNX runtime, and nothing shows yet that it is needed.
- **Vision-model OCR.** Too slow, and too large a download, for a lookup key.

## Consequences

- No new download or runtime for OCR at first.
- The first Play milestone must test Windows OCR on real FFT frames. The test
  frame used a plain font, so FFT's own font is the open risk.
