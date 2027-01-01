# ADR-0020: A top-tier agent translates the whole script ahead of time; the app has no translation model

- **Status:** Accepted (planned, Phase 2). Supersedes ADR-0004, 0005, 0006, 0007, 0008 and 0015; replaces what was left of ADR-0014; amends ADR-0003 and ADR-0019. Amended by ADR-0027: translated and checked per sentence; and by ADR-0044: a small model for text outside the script
- **Date:** 2026-12-11
- **Deciders:** Hieu (no translation model for now; the agent does the full translation, guided by Blue Codex); Claude (batching and checks)

## Context

Blue Codex ran a local translator on the GPU through a bundled
`llama-server`, chosen by a blind test of three models (ADR-0004 to 0008).
TranslateGemma 12B won, but three rounds of the test showed the same faults:
it overrode the forms of address it was given, dropped short phrases and
misread some lines. It was trained for single short requests (about 2K tokens
of input), while the Brief gives each line far more context than that.

Meanwhile the knowledge work had already moved to a top-tier agent: Claude
writes each game's Brief from the whole script (ADR-0019). That agent already
understands who speaks to whom, the forms of address and the idioms, which is
exactly where the local model failed. And for a game with a full script,
every line can be translated before play, so translation speed while playing
no longer matters.

## Decision

- **No translation model in the app, for now.** `llama-server`, the model
  configs, model downloads, the GPU runner, the LLM client and the model test
  are removed. They remain in git history (last in commit `2a514c0`).
- **A top-tier agent (Claude Code) translates the whole script ahead of
  time**, scene by scene, using the Brief. Blue Codex stores the result with
  the game, and Play only looks lines up (ADR-0022).
- **Blue Codex guides the agent so it does not lose context or drift**,
  through its agent server (ADR-0021):
  - The work is cut into **small batches**, one scene each, with long scenes
    split.
  - **Each batch carries all the context it needs:** the rules, the speakers
    with their forms of address, the glossary terms in those lines, the story
    so far, and the last translated lines.
  - **The app keeps track of progress**, not the agent, so a new session
    continues where the last one stopped.
  - **Every submitted batch is checked:** every line exactly once, no English
    left, glossary terms exact, forms of address as in the Cast. A batch
    that fails goes back with the errors.
  - **A review pass per chapter** by a fresh agent.
- **Lines met in play but missing from the script** are queued, and the
  next agent session translates them first.

## Alternatives considered

- **Keep TranslateGemma and fix its prompt** (a short prompt profile, a
  pronoun check, a retry). This would still be weaker than the agent on the
  exact faults seen, and costs a model, a GPU runner and a model test to keep.
- **Agent pre-translates and TranslateGemma covers missing lines live.** This
  keeps all the model machinery for what should be a small share of lines.
  It can come back if the missed-lines list turns out large.
- **One long agent session translating the whole script.** It loses context
  and drifts over thousands of lines, with nothing to catch mistakes. Hence
  the batches and checks.

## Consequences

- The app is much smaller: no sidecar, no DLLs to fetch, no model files, no
  GPU contention. The GPU stays free for the game picture.
- Translation quality now depends on the agent and the Brief, and is checked
  by the app's rules instead of a blind test. How Hieu's corrections are kept
  when a scene is re-translated is decided in the Phase 2 spec (this replaces
  ADR-0015).
- Translating needs a Claude Code session, with Blue Codex open and its agent
  server on. Playing needs neither.
- A game without a full script has nothing to translate ahead. It would need
  a live path again; that is out of scope for now.
