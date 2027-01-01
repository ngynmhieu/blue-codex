//! The Tauri commands, one file per feature. Each command is a thin wrapper:
//! read `AppState`, call `blue_codex_core`, map errors to a `String` the UI
//! shows, emit events. Register every command in `lib.rs`.

pub mod library;
pub mod lookup;
pub mod play;
pub mod update;
