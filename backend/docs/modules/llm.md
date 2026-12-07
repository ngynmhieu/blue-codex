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
└─ translate.rs   TranslationContext (characters, address forms, terms, examples),
                  LineIn, Gloss, LineError; build_messages; translate_lines
```

## Notes

- `translate_lines` asks for JSON matching a schema, checks every line came
  back, retries once on bad output, then returns a per-line error instead of
  failing the batch.
- Tests use a fake `LlmProvider`; `real_translate_smoke` (ignored, in
  `tests/real_gpu.rs`) hits a real server.
- Keep prompts free of personal game text in code and tests; real lines come
  only from `data/` or the app data dir at run time.
