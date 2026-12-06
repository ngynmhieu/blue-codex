//! Feature modules. Each owns its domain logic and, where the UI needs it, a
//! `commands.rs` with its Tauri commands. See backend/docs/modules/<name>.md.

pub mod eval;
pub mod llm;
pub mod models;
pub mod settings;
