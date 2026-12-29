# ADR-0038: GitHub's rules protect main, the version tags and the releases

- **Status:** Accepted
- **Date:** 2026-12-29
- **Deciders:** Hieu (wants the repository safe from unwanted behaviour of AI agents); Claude (the details)

## Context

AI agents write most of this repository, and they work with Hieu's own GitHub account. Nothing
stopped a mistake from landing on `main`, rewriting its history, or replacing a version that the
installed app downloads as an update.

## Decision

- **`main`** cannot be deleted or force-pushed. It takes changes only through a pull request,
  squashed, and only when the checks `frontend` and `backend` have passed.
- **Version tags** (`v*`) cannot be moved or deleted.
- **Published releases** cannot be changed (GitHub's "release immutability").
- **Nobody is exempt,** Hieu included. No approval is asked for: GitHub does not let people
  approve their own pull request, and Hieu is the only one here.
- **Agents also have a written rule** in `.claude/CLAUDE.md`: no merge, tag, release or change to
  these rules without Hieu's word.

```mermaid
flowchart LR
  W["work branch"] --> PR["pull request"]
  PR --> C{"frontend and backend<br/>checks passed?"}
  C -- no --> W
  C -- "yes, and Hieu says so" --> M["main"]
  M --> T["tag v…, never moved"]
  T --> R["release, never changed"]
  X["push straight to main,<br/>force-push, delete"] -. refused .-> M
```

## Turning the rules on

The two rule sets are files in `.github/rulesets/`. GitHub does not read them by itself:

1. **Settings → Rules → Rulesets → New ruleset → Import a ruleset**, pick
   `protect-main.json`, then **Create**. The same for `protect-version-tags.json`.
2. **Settings → General → Releases → Enable release immutability.**

After changing a rule on GitHub, change its file too.

## Alternatives considered

- **Only a written rule for agents:** nothing enforces it.
- **A separate GitHub account with fewer rights for the agents:** the only real lock, because an
  agent with Hieu's account counts as the owner. More to set up; look at it again if the rules
  are not enough.

## Consequences

- These rules stop accidents, not an agent that sets out to get past them.
- The version goes in with the pull request, and the tag is pushed after the merge
  ([making a release](../../tools/release/README.md)).
- Renaming the jobs in `checks.yml` means changing `protect-main.json` and the rule on GitHub, or
  nothing can be merged.
