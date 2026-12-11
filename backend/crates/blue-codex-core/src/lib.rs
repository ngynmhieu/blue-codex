//! Blue Codex core: everything the app does, as plain Rust with no Tauri.
//! The Tauri app (`blue-codex-app`) is a thin layer of commands over this
//! crate. See backend/docs/backend_guidelines.md.
//!
//! - `models`: model configs, file lookup, downloads, the `llama-server` runner
//! - `llm`: OpenAI-compatible chat client and context-aware translation
//! - `eval`: the blind translator test
//! - `library`: the user's games and their Briefs (cast, glossary, story)
//! - `settings`: the user's saved choices
//! - `util`: helpers that know no feature (atomic writes, throttling)

pub mod eval;
pub mod library;
pub mod llm;
pub mod models;
pub mod settings;
pub mod util;
