//! Blue Codex backend. Layout (see backend/docs/backend_guidelines.md):
//! - `app`: Tauri setup, shared state, command registration
//! - `modules`: one folder per feature (models, llm, eval, settings)
//! - `shared`: business-agnostic helpers

pub mod app;
pub mod modules;
pub mod shared;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    app::run()
}
