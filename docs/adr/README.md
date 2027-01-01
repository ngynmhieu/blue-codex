# Architecture Decision Records

Why Blue Codex is built the way it is. One decision per file, in Michael
Nygard's format (Context, Decision, Alternatives, Consequences). The current
shape of the system is in [`../architecture.md`](../architecture.md).

## How to add one

1. Copy [`template.md`](template.md) to `NNNN-short-title.md` with the next
   number.
2. Fill it in; keep it short and free of game text or personal data.
3. Add a row below, in the same change as the code it explains.
4. Never rewrite an accepted record. To change a decision, write a new one
   and set the old one's status to "Superseded by ADR-NNNN".

Write one when a change adds a dependency, a process or a store, moves a
boundary between modules, or reverses an earlier record.

## Index

| # | Decision | Status |
|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted |
| [0002](0002-tauri-svelte-desktop-app.md) | A standalone Tauri 2 + Svelte 5 desktop app | Accepted |
| [0003](0003-generic-core-adapters-plugins-providers.md) | Generic core with input adapters, game data and model providers | Accepted; providers removed by 0020, input is 0022 |
| [0004](0004-local-models-bundled-llama-server.md) | Local models by default, through a bundled llama-server | Superseded by 0020 |
| [0005](0005-one-model-on-the-gpu.md) | One model on the GPU, owned by the ModelRunner | Superseded by 0020 |
| [0006](0006-model-configs-as-data-and-lookup-order.md) | Model configs are data; files are found, never bundled | Superseded by 0020 |
| [0007](0007-translator-chosen-by-blind-test.md) | The translator is chosen by a blind side-by-side test | Superseded by 0020 |
| [0008](0008-structured-llm-output.md) | Structured LLM output with a JSON schema, retried once | Superseded by 0020 |
| [0009](0009-personal-data-stays-out-of-the-repo.md) | Personal data and binaries stay out of the repo | Accepted |
| [0010](0010-feature-modules-frontend-backend.md) | Feature modules on both sides, with docs per module | Accepted; backend layout superseded by 0018 |
| [0011](0011-tauri-commands-and-events.md) | The UI talks to Rust through Tauri commands and events | Accepted |
| [0012](0012-visual-style.md) | Night-blue and gold design system with dithered imagery | Accepted; extended by 0024, type replaced by 0031 |
| [0013](0013-phone-photo-over-lan.md) | Phase 1 input is a phone photo over the home LAN | Superseded by 0022 |
| [0014](0014-automatic-knowledge-no-review-step.md) | Knowledge is built automatically, with no review step | Superseded by 0019 and 0020 |
| [0015](0015-corrections-mark-glosses-stale.md) | Corrections are stored as examples and mark glosses stale | Superseded by 0020 |
| [0016](0016-storage-sqlite-and-game-folders.md) | SQLite for app state, a plain folder per game | Accepted (planned); amended by 0027 |
| [0017](0017-docs-are-the-developer-interface.md) | The docs are the developer's view of the code | Accepted |
| [0018](0018-backend-cargo-workspace.md) | The backend is a Cargo workspace: a Tauri-free core and a thin app | Accepted |
| [0019](0019-game-brief-written-outside-the-app.md) | A game's Brief is written outside the app for now, and Hieu may correct it | Accepted; amended by 0020 |
| [0020](0020-agent-translates-no-translation-model.md) | A top-tier agent translates the whole script ahead of time; no translation model in the app | Accepted (planned); amended by 0027 |
| [0021](0021-agent-server-in-the-app.md) | The agent reaches Blue Codex through an MCP server inside the app, with a relay | Accepted (planned) |
| [0022](0022-capture-card-in-the-app-window.md) | Play shows the capture card in the app window, with subtitles over the picture | Accepted; amended by 0027, 0028 and 0029 |
| [0023](0023-windows-ocr-first.md) | OCR with the Windows built-in engine first, behind a swappable engine | Accepted (planned) |
| [0024](0024-live-dither-and-poster-covers.md) | Live dither engine, one app frame, covers stored as light maps from uploaded posters | Accepted |
| [0025](0025-the-apps-own-window-frame.md) | The app draws its own window frame, and only the content box scrolls | Accepted |
| [0026](0026-importing-a-game-and-the-dev-icon-writer.md) | Games are imported through a folder picker (temp copy, then rename); the app icon is written by a locked-down dev-only endpoint | Accepted |
| [0027](0027-sentences-and-whole-script-search.md) | Translations are stored per sentence, and every search covers the whole script | Accepted; amended by 0040 |
| [0028](0028-read-the-whole-picture.md) | The reader reads the whole picture, one read at a time | Accepted; amended by 0036 |
| [0029](0029-the-window-owns-the-card.md) | The window owns the capture card, and sound is opened apart from the picture | Accepted |
| [0030](0030-a-games-page-starts-play.md) | A game's page starts Play, and asks only what it cannot know | Accepted |
| [0031](0031-one-typeface-three-sizes.md) | One typeface in three sizes | Accepted; subtitles changed by 0039 |
| [0032](0032-play-settings-stand-beside-the-game.md) | Play's settings stand beside the game, and count at once | Accepted; fills in ADR-0030 |
| [0033](0033-play-writes-a-log.md) | Play writes a log of what it reads, and unknown lines say nothing on the screen | Accepted |
| [0034](0034-updates-from-github-releases.md) | A version tag makes a release, and the app offers it as an update | Accepted; amended by 0043 |
| [0035](0035-our-own-setup-window.md) | Our own setup window around the standard installer | Accepted |
| [0036](0036-narration-is-its-own-kind.md) | Narration is its own kind of text, believed when reads agree on the place | Accepted |
| [0037](0037-the-update-is-a-ribbon-on-the-book.md) | The update is a gold ribbon with a wax seal on the Library's open book | Superseded by 0043 |
| [0038](0038-rules-protect-the-repository.md) | GitHub's rules protect `main`, the version tags and the releases | Accepted |
| [0039](0039-subtitles-use-the-apps-font.md) | Subtitles use the app's font, and two lines look the same | Accepted; replaces the subtitles part of 0031 |
| [0040](0040-lines-the-game-words-differently.md) | A long line may be worded a little differently than the script | Accepted; amends 0027 |
| [0041](0041-speakers-titles-in-vietnamese.md) | Speakers' titles are shown in Vietnamese, their names are not | Accepted |
| [0042](0042-the-library-shows-one-game.md) | The Library shows one game, as large as the window | Accepted |
| [0043](0043-a-new-version-comes-as-a-comet.md) | A new version comes as a comet, and installs when the Library shows it | Accepted; supersedes 0037, amends 0034 |
| [0044](0044-a-small-model-for-text-outside-the-script.md) | A small model on the PC translates text outside the script, on demand | Accepted; amends 0020 |
