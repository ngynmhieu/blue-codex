# Blue Codex — agent guide

A personal Windows app that translates English game dialogue into Vietnamese
with local LLMs. Tauri 2 (Rust core) + SvelteKit (Svelte 5) frontend.

## Rule 1 — The docs are how the developer understands the code

Assume the developer will **not read the code**. They read the docs, and open
the code only when something is critical and they need to understand it
exactly. So the docs must always describe the code as it is, well enough to
understand the system without opening a source file.

Every change that adds or changes behaviour, structure or a decision ships
with its docs **in the same change**, never "later":

- **Update** every doc the change makes wrong or incomplete: the module docs
  (`*/docs/modules/<feature>.md`), the top-level guidelines,
  `docs/architecture.md` (components, commands and events, flows, data), the
  README, and the skills if a workflow changed.
- **Add a doc** for anything new: a new module, screen, command, pipeline,
  store or workflow gets its own section or file, and a row in the
  documentation map below.
- **Draw a diagram** when the change adds or changes a flow, a process, a
  dependency between modules or a data shape: Mermaid in the Markdown, so it
  renders on GitHub and diffs as text. Update existing diagrams the change
  makes wrong.
- **Record decisions:** a new dependency, process, store, module boundary or
  the reversal of an earlier choice gets an ADR in `docs/adr/`.
- **Write for a reader who skips the code:** what it does, why, how the
  pieces connect, and where to look. Name files and functions so they can be
  found, but explain in words and diagrams rather than pasting code.
- Before saying work is done, re-read the docs you touched against the final
  code. A change whose docs are stale is not done.

## Rule 2 — Read the docs before doing anything else

Before you read code, plan or edit, open `docs/architecture.md`, the guideline
of the top-level module you will touch, then the doc of the feature inside it.
They say where code goes, what each module may import, and what is already
decided.

## Documentation map

| Where | Read when |
|---|---|
| `docs/architecture.md` | First, to see the whole system: components, processes, commands, data flow |
| `docs/adr/` | Before changing anything a decision record covers; add a record for a new architectural choice |
| `docs/superpowers/HANDOFF.md` | Starting a session: where things stand, decisions already made, rules |
| `docs/superpowers/specs/` | Product design (the binding authority) |
| `docs/superpowers/plans/` | Implementation plans, one per phase |
| `frontend/docs/frontend_guidelines.md` | Any change under `frontend/` |
| `frontend/docs/styling_guidelines.md` | Any markup or CSS change |
| `frontend/docs/dithering_guidelines.md` | Making or changing any image or illustration (generators in `tools/dither/`) |
| `frontend/docs/modules/<feature>.md` | Changing that feature's UI (`models`, `eval`, `library`) |
| `backend/docs/backend_guidelines.md` | Any change under `backend/` |
| `backend/docs/modules/<feature>.md` | Changing that feature's Rust code (`models`, `llm`, `eval`, `settings`, `library`) |
| `models/docs/models_guideline.md` | Adding or changing a model config |
| `tools/brief/README.md` | Writing or changing a game's Brief, or rebuilding the test fixture from it |

## Repository layout

```
blue-codex/
├─ .claude/            this guide + project skills (skills/<name>/SKILL.md)
├─ frontend/           SvelteKit SPA: app shell, shared, one folder per feature
├─ backend/            Rust Cargo workspace: crates/blue-codex-core (all logic, no Tauri)
│                      + crates/blue-codex-app (Tauri window, state, commands)
├─ models/             model configs (JSON data, bundled with the app)
├─ scripts/            setup scripts (fetch llama-server)
├─ tools/dither/       dithered-image generators + reference images
├─ tools/brief/        fills the translator-test fixture from a game's Brief (ADR-0019)
├─ docs/               architecture.md + adr/ (decision records)
│  └─ superpowers/     spec, plans, handoff (local only, gitignored)
└─ data/               personal data, gitignored, never committed
```

A feature has the same name everywhere: the UI in `frontend/src/lib/modules/models`
calls the commands in `backend/crates/blue-codex-app/src/commands/models.rs`,
which call the logic in `backend/crates/blue-codex-core/src/models`.

## Skills

| Skill | Use it to |
|---|---|
| `add-model` | Add a model config (a new GGUF or an external server) |
| `add-feature` | Add a feature across the core crate, the app crate and the frontend |
| `design-system` | Build or restyle UI with the Blue Codex tokens and `bc-*` classes |
| `verify` | Run every check before saying work is done |

## Working rules

- **English only:** reply and write files in English.
- **Personal data:** game scripts, the eval fixture and translations live under
  `data/` or the app data dir (`%APPDATA%\dev.hieu.bluecodex\`). They are never
  committed, published or pasted into public places.
- **No binaries in git:** model weights are never committed or bundled;
  `llama-server` comes from `scripts/fetch-llama-server.ps1`.
- **No Docker** on this machine.
- **Commits:** only when a plan step or Hieu says so. End the message with the
  Co-Authored-By line for the model you run on.
- **Decisions:** offer one recommendation with a short reason, not a menu.
- **Look:** night blue and gold, dithered imagery; never a terminal or
  monospace look.

## Commands (from the repo root)

```
npm install                 # installs the frontend workspace and the Tauri CLI
npm run dev                 # tauri dev: Vite on :1420 + the Rust app
npm test                    # vitest (frontend) + cargo test (backend)
npm run check               # svelte-check
npm run build               # NSIS installer in backend/target/release/bundle/
```
