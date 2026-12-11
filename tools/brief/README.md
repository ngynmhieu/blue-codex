# Brief tools

A game's **Brief** is its preparation notes for the translator, as an interpreter
would prepare before a job (ADR-0019): the **Cast** (who's who, and how each
character addresses each other one), the **Glossary** (one fixed Vietnamese
rendering per term or idiom) and the **Story** (every scene in order, with a
"story so far" per chapter). It is personal data derived from the game script,
so it lives under `data/games/<game>/` (gitignored) and is never committed.

## Files of a Brief

```
data/games/<game>/
├─ game.json                 card (what the game is) + register (pronoun and tone rules)
└─ knowledge/
   ├─ characters.json        Cast: description, arc notes, forms of address
   ├─ terms.json             Glossary: { en, vi, kind, note? }
   ├─ summaries.json         Story: chapters → story_so_far + scenes { id, title, summary }
   └─ examples.json          optional style examples: { en, vi, note? } from other script lines
```

`game.json`'s `source_document` names the script (a path from the repo root,
under `data/source/`). The tool reads it for the previous lines.

```mermaid
flowchart LR
  subgraph brief["Brief (data/games/fft)"]
    game["game.json<br/>card + register"]
    cast["characters.json<br/>Cast"]
    terms["terms.json<br/>Glossary"]
    story["summaries.json<br/>Story, scene ids in play order"]
    ex["examples.json<br/>style examples"]
  end
  script["script<br/>(source_document)"]
  fx["fixture line<br/>{id, scene, speaker, listener, en}"]
  tool["apply-brief.mjs"]
  ctx["line context<br/>game_card, characters, terms,<br/>story_so_far, scene_summary,<br/>examples, previous"]
  brief --> tool
  script --> tool
  fx --> tool
  tool --> ctx
```

**How time works.** Scene ids in `summaries.json` give the story order. A
character's `arc` note or `addresses` entry with `"since": "<scene id>"` takes
effect from that scene on. A later address entry for the same listener
replaces the earlier one (Delita → Ramza: `tớ/cậu`, then `ta/cậu` from
`c1-partings`). So the translator of a line only learns what the story has
shown so far.

**What a line gets** (`apply-brief.mjs`), matching the translate prompt's
`TranslationContext` (`backend/crates/blue-codex-core/src/llm/translate.rs`):

| Field | Filled with |
|---|---|
| `game_card` | `game.json` card + register |
| `characters` | speaker, listener and anyone named in the line: description + arc notes so far, and their forms of address to each other as of the scene |
| `terms` | the whole glossary (the prompt keeps only terms whose English appears in the line, case-insensitively, so each `en` must not match ordinary words) |
| `story_so_far` | the chapter's story so far + the summaries of the earlier scenes in that chapter |
| `scene_summary` | chapter and scene title, the scene's summary, and "This line: A speaks to B." |
| `examples` | every entry of `examples.json` except one with the same English as the line (Hieu's corrections join later, ADR-0015) |
| `previous` | the 5 script lines before this one, stopping at a section heading: `{ speaker, en, vi: null }`, `speaker` null for a stage direction |

The translate prompt turns the line's speaker and listener into one sentence
with the single address pair that applies (see `backend/docs/modules/llm.md`),
so `characters` may hold every pair without confusing the model.

## Use it for the translator test

```
node tools/brief/apply-brief.mjs data/games/fft data/eval/fft-30-nobrief.jsonl data/eval/fft-30-brief.jsonl
```

Then copy the output over the app's fixture **from a PowerShell opened from
the Start menu** (a shell inside the Claude app writes into its own redirected
AppData instead):

```
Copy-Item data\eval\fft-30-brief.jsonl "$env:APPDATA\dev.hieu.bluecodex\eval\fft-30.jsonl"
```

After editing the Brief, run both steps again.
