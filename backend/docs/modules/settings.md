# Settings (backend)

## Overview

The user's saved choices, in `settings.json` under the app data dir.

## Structure

```
blue-codex-core/src/settings/mod.rs
                          Settings { model_files, model_endpoints, translator_model };
                          load (missing → defaults; corrupt → kept as settings.json.bad),
                          save (atomic)
```

## Notes

- Change settings through `AppState::update_settings(|s| …)`, which saves
  and only then keeps the change in memory.
- Every field has a default (`#[serde(default)]`), so adding a field never
  breaks an existing file. Add new fields the same way.
