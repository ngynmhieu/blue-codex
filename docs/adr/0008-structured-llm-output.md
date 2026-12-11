# ADR-0008: Structured LLM output with a JSON schema, retried once

- **Status:** Superseded by ADR-0020 (no translation model in the app; removed 2026-12-11)
- **Date:** 2026-12-06
- **Deciders:** Claude (builder's call)

## Context

Translations and knowledge must come back as data the code can trust:
right line ids, no missing lines, no prose around the JSON. Local models
sometimes add `<think>` blocks or code fences, or drop lines.

## Decision

- Requests send a JSON schema as `response_format: json_schema` (strict);
  the reply is parsed into serde types.
- Replies are cleaned (a leading `<think>…</think>` block and ``` fences are
  stripped) before parsing.
- `translate_lines` checks every requested line came back. On bad output it
  retries **once**, feeding the error back; after that, the failing lines get
  a per-line error and the rest of the batch is kept.
- The translator receives context in layers, trimmed to fit: game card →
  characters in the scene with forms of address → terms → story so far and
  scene summary → the user's own corrected examples → the lines with
  neighbours.

## Alternatives considered

- **Free-text replies parsed with heuristics** — fragile and silent when wrong.
- **Fail the whole batch on one bad line** — wastes slow GPU work.

## Consequences

- Every LLM feature defines its schema next to its serde types.
- Callers must handle per-line errors (the eval counts them as failures).
