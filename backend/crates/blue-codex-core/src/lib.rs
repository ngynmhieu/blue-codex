//! Blue Codex core: everything the app does, as plain Rust with no Tauri.
//! The Tauri app (`blue-codex-app`) is a thin layer of commands over this
//! crate. See backend/docs/backend_guidelines.md.
//!
//! - `library`: the user's games and their Briefs (cast, glossary, story)
//! - `ocr`: reads the words in a picture
//! - `lookup`: text outside the script, in an area of the picture, through a small model
//! - `play`: finds the text of a speech bubble or of narration in the game's script
//!
//! Phase 2 adds the `agent` server (ADR-0020 to ADR-0023).

pub mod library;
pub mod lookup;
pub mod ocr;
pub mod play;
