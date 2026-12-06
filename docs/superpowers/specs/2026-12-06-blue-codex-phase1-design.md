# Blue Codex — Phase 1 design

Date: 2026-12-06 · Owner: Hieu · Status: draft for approval

## 1. Intent

Hieu plays *Final Fantasy Tactics – The Ivalice Chronicles* on a Nintendo Switch and struggles with its dialogue, which is written in a deliberately archaic English ("Thou art a fool, Ramza"). Machine translation of a single line loses who is speaking, their relationship, the story so far, and the game's own terms, so the Vietnamese comes out wrong in tone and in meaning.

Blue Codex is a personal tool that **knows the story before you play it**. You give it one document about a game, it builds story knowledge from that document, and while you play you photograph the TV with your phone and get a Vietnamese translation that fits the scene, in a few seconds.

It is a **standalone project**, separate from The Nocturnal Athenaeum (which is too big to carry this). It is built generic from the start: FFT is the first game, other games come next, and films with subtitles may come later.

## 2. Goals (phase 1)

1. **Prepare a game from one document.** The user picks or creates a game and uploads one document (a wiki script page, a subtitle file, plain notes). The model reads it and builds the game's knowledge **automatically, with no human review step**.
2. **Pre-translate the script** when the document contains one, so most lines are already glossed before play starts.
3. **Phone photo → translation.** During play the user opens the Blue Codex page on their phone, takes a photo of the dialogue box, and sees the line in Vietnamese with its speaker and neighbouring lines.
4. **Corrections stick.** The user can edit a translation and choose how one character addresses another (cậu/tớ, anh/em…). Edits are saved to the game's knowledge and reused for similar lines.
5. **Generic core.** Input methods are adapters, games are data plugins, and models are swappable providers. Adding a game is data; adding a chat model is a config file.

## 3. Non-goals (phase 1)

- Real-time capture of the Switch's screen (capture card, overlay on the TV). That is phase 2.
- Audio or voice translation.
- Hosting on the internet, accounts, multiple users, sharing knowledge between people.
- A native mobile app. The phone side is a web page.
- Translating anything other than into Vietnamese (the language pair is stored per game, but only en→vi is tested).
- Films and subtitles as a product. The design must not rule them out, but phase 1 does not build or test them.

## 4. Anti-goals (would make it a failure even if it works)

- **A review step the user must complete** before playing. Knowledge is built and used automatically.
- **Assuming a document shape** (prologue, chapters, scenes). The model infers whatever structure the document has.
- **Images saved to the phone's gallery** or kept on the PC after a translation is done, unless the user asks.
- **Anything leaving the home network** by default. A cloud model is allowed only if the user turns it on.
- **Publishing or redistributing** a game's script or its translation. Scripts are copyrighted; everything stays on Hieu's machine for personal use.
- **Slow enough to break play.** If a translation takes long enough that the user gives up and guesses, the tool has failed.

## 5. Constraints

- **Hardware:** Ryzen 5 7500X3D, 32 GB RAM, RTX 5060 Ti with **16 GB VRAM**. Qwen3.8-27B at Q3_K_XL takes about 13–14 GB, so **only one large model fits in VRAM at a time**. OCR runs on the CPU to keep VRAM for the language model.
- **Network:** PC and phone on the same home Wi-Fi. Plain HTTP on the LAN is fine: the phone page uses `<input type="file" accept="image/*" capture="environment">`, which opens the camera without HTTPS and without saving to the gallery.
- **Language:** Vietnamese must keep full diacritics end to end (fonts, OCR, storage, model output).
- **Copyright:** personal use only (see anti-goals).
- **Context window:** the local model runs with `n_ctx` 16,384, so building knowledge from a long document must work in pieces (map/reduce), not in one prompt.
- **No Docker.** Same rule as Hieu's other project; everything runs as plain processes on Windows.

## 6. Approaches considered

**How the screen gets to the PC**

| Option | Trade-off | Decision |
|---|---|---|
| Phone photo through a LAN web page | Free, works today; a few seconds per capture; photos of a TV are skewed and glare-prone | **Phase 1** |
| Capture card (UGREEN CM716 about 525k VND) + dock | Clean frames, enables real-time; costs money; needs the dock | Phase 2 |
| Switch's own screenshots exported to the PC | Clean images; slow to transfer during play | Later adapter |

**Where the model runs**

| Option | Trade-off | Decision |
|---|---|---|
| Local, through an OpenAI-compatible server (llama.cpp / the Athenaeum `models` service / LM Studio / Ollama) | Free, private, offline; quality limited by 16 GB VRAM | **Default** |
| Cloud (Claude API) | Best quality, fastest; costs money; data leaves the house | Optional provider, off by default |

**What it is built with**

| Option | Trade-off | Decision |
|---|---|---|
| Tauri 2 (Rust core) + Svelte 5 screens, one installable desktop app | Small, fast, little RAM (more left for models); built-in sidecar support for model processes; Rust is new to Hieu and slower to learn | **Chosen by Hieu** (wanted popular frameworks, and something other than his usual Python + React) |
| Python (FastAPI) + React | Best AI/OCR libraries, fastest to build; what Hieu already uses on every project | Rejected: Hieu wants to try something new |
| Bun + Hono + Svelte (all TypeScript) | One language, productive at once; weaker image/OCR tools; runs as a browser tab, not an app | Rejected |
| Laravel Rust | Full-featured, official Laravel; public beta days old (0.1.x), aimed at hosted web apps | Rejected for now; revisit after 1.0 |

**How the app is shaped**

| Option | Trade-off | Decision |
|---|---|---|
| Generic core + input adapters + game plugins (data) + model providers | A little more structure up front; new games and inputs cost no core changes | **Chosen** (Hieu asked for a generic core) |
| A single FFT-specific script | Fastest to a demo; throwaway for the next game | Rejected |
| Build inside The Nocturnal Athenaeum | Reuses its stack; drags in a large unrelated app | Rejected (Hieu: "too big") |

## 7. How it works

### 7.1 Architecture

```
 Adapters (how input arrives)          Core                                   Plugins & providers
 ───────────────────────────          ─────────────────────────────          ─────────────────────
 Phone page (photo upload)   ──►      Prepare pipeline                        Game plugin (data):
 [later: capture card,                 ingest → structure → knowledge →        game.json, knowledge/,
  Switch screenshots,                   pre-translate                          script/, glosses/, memory/
  PC hotkey + clipboard]               Play pipeline                          OCR provider (PaddleOCR via ONNX / VLM)
                                        image → read → locate → context →     LLM provider (OpenAI-compatible,
                                        translate → store                       Anthropic)
```

- **Adapters** turn an input into a request to the core: "here is an image for game X". Phase 1 has one adapter, the phone page.
- **Core** has two pipelines (below) and knows nothing game-specific.
- **Game plugin** is a folder of data. Nothing in it is code.
- **Providers** sit behind small interfaces (`OcrProvider.read(image)`, `LlmProvider.chat(messages, json_schema)`) so they can be swapped by config.

### 7.2 Prepare pipeline (per game, once)

1. **Ingest.** Accept one document: HTML, TXT, Markdown, SRT/VTT, or PDF. Convert it to clean text, keeping whatever structure hints exist (headings, speaker prefixes, timestamps).
2. **Structure.** The cleaned text is numbered line by line. The model reads it in chunks and returns **annotations that point at those line numbers** (where a group starts, which lines are dialogue, who speaks each), never a retyped copy of the text. Code then builds the **ordered list of lines** `{text, speaker?, group_path[]}` from the original text, so the English stays exact for fuzzy matching and the model writes far fewer tokens. `group_path` is any depth the document suggests (`["Chapter 1", "Partings"]` for FFT, `["Episode 3"]` for a film, empty for notes). If no dialogue is found, the document is treated as background notes only. *(Builder's call, from the review: retyping every line would be slow and could alter the text.)*
3. **Knowledge** (map/reduce over groups so each call fits in 16k):
   - **Characters:** name, aliases, short description, relationships, and for each pair that speaks, the Vietnamese forms of address (e.g. Delita→Ramza: cậu/tớ), which may change over the story.
   - **Terms:** proper nouns and game terms with one fixed Vietnamese rendering each (e.g. Zodiac Stones → Thánh Thạch Hoàng Đạo).
   - **Summaries:** a short summary per group and a running "story so far" at each group boundary.
4. **Pre-translate** (only if step 2 found dialogue lines): translate **in story order**, scene by scene, with the context layers in 7.4, storing one gloss per line. Play can start as soon as the first group is glossed; lines not yet glossed are translated live. Rough estimate for FFT (about 8,000 lines): knowledge in under an hour, full pre-translation a few hours, so a first full prepare is something to start in the evening and leave. *(Builder's call.)*
5. Progress streams to the PC UI as it goes (counts, a feed of what was learned, latest gloss). It can be paused and resumed and can run in the background. **No review step**: results are usable as soon as they exist.

### 7.3 Play pipeline (per photo)

1. Phone uploads the photo to the PC.
2. **Preprocess** (Rust `image` / `imageproc`): fix rotation, crop to the likely dialogue box, boost contrast, reduce glare.
3. **Read** the text: PaddleOCR models (the same ones RapidOCR uses) through ONNX Runtime on the CPU by default; a vision-language model as an alternative provider.
4. **Locate:**
   - *With a script:* fuzzy-match the OCR text against the game's lines (the `rapidfuzz` crate), favouring lines near the last match in this session. Rough OCR is enough here. Above a confidence threshold, return the stored gloss and neighbouring lines immediately.
   - *Without a script, or below the threshold:* translate live, using the OCR text plus the context layers.
5. **Respond** with speaker, English source, Vietnamese gloss, neighbours and scene locator (`Ch.1 / Partings / L.14`). If OCR is unreadable, say so and suggest a retake.
6. **Store** the capture (text, match, timing) in the session log, then discard the image unless the user turned on keeping images.

### 7.4 Context given to the translator

In this order, trimmed to fit the context window:

1. Game card (title, setting, tone, target register).
2. Characters in the scene, with their current forms of address.
3. Terms that appear in the lines, with their fixed renderings.
4. Story so far (summary up to this group) and the scene summary.
5. Retrieved examples: the user's own edits on similar lines (examples beat rules).
6. The line(s) to translate, with neighbours.

Output is JSON validated against a schema (serde types; the schema is sent to the model as a JSON-schema constraint): `{speaker, vi, notes?}`.

### 7.5 Corrections

Editing a line on the phone saves the new Vietnamese as an example in `memory/`. Choosing a form of address updates that character pair in the knowledge from that point in the story on.

Stored glosses that the change affects (later lines where that pair speaks) are **marked stale**, never silently kept *(builder's call, from the review)*. A stale line that gets matched during play is re-translated live at that moment. While the GPU is idle, a background job re-glosses stale lines in story order, so most of them are fresh before you reach them.

### 7.6 Models

Two roles:

- **Knowledge builder:** Qwen3.8-27B (already set up in Hieu's `models` service, long-context, good at structured output).
- **Translator:** chosen by a **side-by-side test** before building the play pipeline: Qwen3.8-27B vs Hy-MT3-7B vs TranslateGemma-12B on about 30 FFT lines picked to cover archaic English, forms of address and game terms. Hieu judges the output blind. No reliable public en→vi benchmark exists, so this test decides.

Only one large model fits in VRAM, so one component, the **model runner** inside Blue Codex, owns the GPU *(builder's call, from the review)*:

- It starts and stops its own llama.cpp server processes (OpenAI-compatible) from per-model JSON configs kept in the Blue Codex repo, so the app never depends on another project being able to swap models. Any other OpenAI-compatible endpoint or the Claude API can still be configured instead, in which case loading is not Blue Codex's job.
- Prepare uses the builder for steps 2–3, then swaps to the translator for step 4. If the side-by-side test picks Qwen3.8-27B as translator too, no swap happens.
- **Play has priority.** When a phone capture arrives while Prepare is running, Prepare pauses at its next chunk boundary, the translator is loaded, and the capture is served. Prepare resumes once no capture has arrived for a few minutes.
- The side-by-side test is the first step of the build, because its result decides how often swaps happen.

**Finding model files** *(builder's call)*: `llama-server` ships inside the app; model weights (`.gguf`, several GB) do not. A **Models** screen in Settings resolves each model config (`hf_repo`, `gguf_file`, parameters) in this order: Blue Codex's own models folder, then the local Hugging Face cache (where Hieu's Athenaeum `models` service already keeps Qwen3.8-27B), then a file the user picks, then a one-time download from Hugging Face with progress. It never scans the whole disk. A model can instead point at an already running OpenAI-compatible server by URL, in which case the runner does not start a process for it.

### 7.7 Storage

- **SQLite** for games, sessions, captures and job progress.
- **Per-game plugin folder** (portable, human-readable):

```
games/<game-id>/
  game.json          title, languages, card, created, source document name
  source/            the uploaded document (never leaves the PC)
  script/lines.jsonl ordered lines {id, text, speaker, group_path}
  knowledge/         characters.json, terms.json, summaries.json
  glosses/lines.jsonl {line_id, vi, model, created}
  memory/edits.jsonl  user corrections and address choices
```

### 7.8 Pairing and security

The PC app shows a QR code with its LAN address and a pairing code. Scanning it opens the phone page and stores a token in a cookie. Requests without the token are refused. The server listens on the LAN only.

## 8. Interface

Visual design is settled and lives in two artifacts:

- **Design system:** [Blue Codex Design System](https://claude.ai/artifact/XW8RC3STFRQJ7encQgrvTT): tokens (deep-blue night palette, gold as the single accent, lapis), type (Cormorant Garamond display, Mona Sans UI with condensed capitals, Literata for Vietnamese), components, dithered imagery, and motion (Lenis smooth scroll on PC only, 700 ms reveals, 150 ms hovers).
- **Screens:** [Blue Codex · Design canvas](https://claude.ai/artifact/HWL9wkXJk7bvYvjjM2u6UT), row "Screens · phase 1":
  - PC: **Library**, **Prepare · Add document** (shows "What it found"), **Prepare · Build knowledge** (progress, counts, learned-just-now feed, latest gloss), **Play · Connect phone** (QR, session log).
  - Phone: **Capture**, **Reading**, **Result**, **Edit**.

The phone page must open fast and work one-handed: native scrolling, sentence-case buttons, large tap targets.

## 9. Success criteria

1. FFT can be prepared from the fandom wiki script page with no manual editing of the document and no review step. (Checked: the whole script, prologue to chapter 4 plus the side stories, is a single page, "Final Fantasy Tactics: The Ivalice Chronicles script".)
2. For a photo of a line that exists in the script, the phone shows the correct line's translation in **under 8 seconds** on the home Wi-Fi (target; measured on 20 real captures, at least 18 must match the right line).
3. For a line not in the script, a live translation arrives in under 20 seconds.
4. In a blind read of 30 test lines, Hieu rates the chosen translator's output as understandable and in the right tone for most of them, with forms of address consistent within a scene.
5. Adding a second game needs no code changes.

## 10. Decided by Hieu

- Name **Blue Codex**; separate project.
- Generic core with adapters, game plugins and swappable models.
- One document per game; knowledge built automatically; **no review step**; script pre-translated when present.
- Phone photo through a web page for phase 1; real-time improvements in phase 2.
- Prefer translation-oriented models; pick the translator by side-by-side test.
- Visual design: the design system and screens above.
- Plays FFT in **Enhanced** mode.
- Built with **Tauri 2 + Svelte 5** as an installable Windows app.

## 11. Left to the builder (Claude's calls, correctable)

Hieu chose **Tauri 2 + Svelte 5**. Within that:

- **App:** Tauri 2. The Svelte screens run in the window; the Rust core holds the pipelines, storage and model runner. `llama-server` is bundled as a Tauri **sidecar** (or pointed at Hieu's existing model files).
- **Screens:** Svelte 5 + TypeScript + Vite, styled with the design system's tokens as CSS variables. Lenis on PC screens only.
- **Phone page:** a second, light Svelte build served on the LAN by an **Axum** server started inside the Rust core. No Lenis; plain file upload from the camera input.
- **Rust libraries:** `tokio` (async), `axum` (phone server), `rusqlite` (SQLite), `ort` (ONNX Runtime for PaddleOCR), `image` + `imageproc` (preprocessing), `rapidfuzz` (matching), `reqwest` (OpenAI-compatible and Anthropic HTTP calls), `serde` / `schemars` (JSON and schemas), a PDF/HTML-to-text crate for ingest.
- **Screens ↔ core:** Tauri commands (`invoke`) for actions and Tauri events for Prepare progress, instead of HTTP and Server-Sent Events.
- **Installer:** Tauri's Windows bundler (NSIS `.exe`). Model files are not bundled; they are downloaded once or found on disk.
- **Fuzzy-match threshold and locality window:** tuned during the play test.
- **Prompt wording, chunk sizes, map/reduce shape.**
- **Model server:** talk to any OpenAI-compatible endpoint; Hieu's existing `models` service is the default target.

## 12. Risks to check early

- **Script mode: Enhanced** (decided by Hieu). The wiki page does not say which mode its text comes from. The first play test checks this: photograph about 10 lines from Chapter 1 and compare them with the wiki text. If they differ, the fuzzy match will fall below its threshold on many lines and live translation covers them; the fix is then a better source document, not a code change.
- **Repository:** a new folder `sources/blue-codex` next to the Athenaeum.

## 13. Phase 2 (not designed here)

Capture card input and real-time capture, an overlay or second-screen view, faster models or speculative pre-loading of the next lines, Switch screenshot import, more games, and films with subtitles.
