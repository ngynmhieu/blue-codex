# Models (frontend)

## Overview

The Models settings screen (`/settings/models`): for every model config it
shows where the model is (file, external server, or missing), and lets the
user pick a GGUF file, set a server URL, download from Hugging Face, load or
unload it on the GPU, and choose the translator. The Rust side is
`backend/crates/blue-codex-core/src/models` (see `backend/docs/modules/models.md`).

## Structure

```
lib/modules/models/
├─ api.ts                 listModels, setModelFile, setModelEndpoint, downloadModel,
│                         loadModel, unloadModel, setTranslator, onDownloadProgress,
│                         pickGguf; types Role, LocationKind, ModelStatus, DownloadProgress
├─ index.ts               re-exports api.ts (used by eval: listModels, setTranslator, ModelStatus)
├─ widgets/
│  ├─ ModelRow.svelte     one model: status, file/URL actions, download progress, load
│  └─ ModelRow.test.ts
└─ pages/
   ├─ ModelsPage.svelte   lists rows, listens to `model-download`, refreshes after actions
   └─ index.ts
```

## Notes

- Loading and unloading are refused while a model test runs (the test owns
  the GPU); the page asks `evalRunning()` from `$lib/modules/eval` and the
  Rust side enforces it too.
- Download progress arrives as the `model-download` event, at most ~5 per
  second plus a final one.
- Paths are shown in `--font-code`; everything else uses the UI font.
