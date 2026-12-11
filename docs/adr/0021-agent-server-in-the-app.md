# ADR-0021: The agent reaches Blue Codex through an MCP server inside the app, with a relay

- **Status:** Accepted (planned, Phase 2)
- **Date:** 2026-12-11
- **Deciders:** Hieu (the server lives in the app and is switched on there, the way Blender's add-on works); Claude (relay, port and token)

## Context

The agent that translates ahead of time (ADR-0020) has to ask Blue Codex for
batches and hand back results. Claude Code talks to tools through MCP. It
starts local MCP servers itself, as child processes that talk over their
input and output (stdio).

Programs that Claude starts run inside the Claude app's Windows container.
Their writes to `%APPDATA%` land in a private copy that Blue Codex cannot
see: games written that way only appeared when the app itself was started
from Claude's terminal. So whatever writes the translation store must be the
real app, not a process Claude starts.

## Decision

The same pattern as the Blender add-on:

- **The app hosts an agent server**, off by default. Hieu switches it on from
  the game's page. It listens on this PC only (localhost) and requires a token
  that the app shows.
- **A thin relay**, `blue-codex-app.exe --mcp`, is what Claude Code starts.
  It runs with no window and only passes MCP messages between Claude Code
  (stdio) and the app's server (localhost). It never reads or writes game
  files itself.
- **The app does all the work:** it builds the batches, runs the checks and
  writes the translation store. The game page shows each batch as it lands.
- The server offers a `translate` prompt (the instructions, which Claude Code
  shows as a slash command) and tools such as `next_batch`, `submit_batch`,
  `chapter_for_review`, `submit_fixes` and `progress`. The exact list is set
  in the Phase 2 spec.

```mermaid
flowchart LR
  cc["Claude Code"] -- "MCP over stdio" --> relay["blue-codex-app.exe --mcp<br/>relay, no window"]
  relay -- "localhost + token" --> app["Blue Codex app<br/>agent server (switched on)"]
  app --> store[("games/&lt;id&gt;/<br/>translation store")]
```

## Alternatives considered

- **A headless MCP program that writes the store itself.** Simpler, and the
  app need not be open. But Claude starts it inside its container, so its
  writes would land in the redirected AppData and the app would never see
  them.
- **The server inside the app with no relay** (Claude Code connecting over
  HTTP directly). Possible, but the relay keeps the Claude Code side a plain
  local stdio server, like Blender's, with one fixed command to configure.

## Consequences

- Blue Codex must be open, with the server on, while the agent translates.
- Nothing can submit translations while the server is off. While it is on,
  only a caller with the token can.
- The app gains a local server and a second start-up mode (`--mcp`), so it
  needs a new MCP dependency. That dependency is chosen in the Phase 2 spec.
