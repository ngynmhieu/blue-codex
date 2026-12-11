# LLM (backend)

## Overview

Talking to a running model: an OpenAI-compatible chat client and the
context-aware translation prompt built on it. It knows nothing about which
model runs or where — callers pass a base URL (from `ModelRunner::ensure`).

## Structure

```
blue-codex-core/src/llm/
├─ mod.rs         Role, Message, ChatRequest, LlmError, trait LlmProvider { chat }
├─ openai.rs      OpenAiCompatible — POST {base}/v1/chat/completions; merges the
│                 config's request_extra; json_schema response_format (strict)
└─ translate.rs   TranslationContext (characters, address forms, terms, story,
                  scene, examples, previous lines), LineIn (id, speaker, listener,
                  text), Gloss, LineError; build_messages; translate_lines
```

## The translation prompt

`build_messages` writes one system message (the rules) and one user message
(the context, then the lines). The parts closest to the lines are the ones
the model needs most, so they come last:

```mermaid
flowchart TB
  sys["System: translate the meaning, not the words; use an idiom when one fits;<br/>read previous lines but translate only the given lines;<br/>use the forms of address given; use the terms exactly; no English left; JSON only"]
  g["## Game: card + register"]
  c["## Characters: name + description<br/>(no address pairs here)"]
  t["## Terms: only those whose English is in a line"]
  s["## Story so far"]
  sc["## Current scene"]
  ex["## Style examples: other lines, for tone only"]
  pv["## Previous lines: the lines spoken just before,<br/>with their Vietnamese when known"]
  who["## Who speaks to whom: per line, e.g.<br/>Tietra speaks to Delita. Tietra calls themself 'em' and calls Delita 'anh'."]
  ln["## Lines to translate: JSON [{id, speaker, listener, text}]"]
  sys --> g --> c --> t --> s --> sc --> ex --> pv --> who --> ln
```

- **Who speaks to whom** gives only the one address pair for the line's
  speaker and listener, looked up in the characters' `addresses`. A line
  without a listener lists all of the speaker's pairs instead; an unknown pair
  says only who speaks to whom. Listing every pair of everyone present made
  the models pick the wrong one (run `20261209-140029-737`).
- **Previous lines** let a line be read as an answer ("Calm myself?" after
  "You must calm yourself!"). `previous` is optional in the JSON, so fixtures
  without it still load.
- Every part is skipped when it is empty.

## Notes

- `translate_lines` asks for JSON matching a schema, checks every line came
  back, retries once on bad output, then returns a per-line error instead of
  failing the batch.
- Tests use a fake `LlmProvider`; `real_translate_smoke` (ignored, in
  `tests/real_gpu.rs`) hits a real server.
- Keep prompts free of personal game text in code and tests; real lines come
  only from `data/` or the app data dir at run time.
