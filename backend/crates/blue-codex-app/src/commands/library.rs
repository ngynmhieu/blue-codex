//! Tauri commands for the Library: the user's games and their Briefs.
//! The Brief is read-only (ADR-0019); a game's cover can be set and removed. Errors are sentences the UI shows as is.

use crate::state::AppState;
use blue_codex_core::library::{Brief, CoverSettings, GameSummary, OpeningLine};
use serde::Serialize;
use tauri::State;

#[derive(Debug, Clone, Serialize)]
pub struct GameList {
    /// The games folder, shown when it is empty so the user knows where to
    /// put a game.
    pub dir: String,
    pub games: Vec<GameSummary>,
    /// The line on the opening pages of the book; none if no game names one.
    pub opening: Option<OpeningLine>,
}

/// Every game in the games folder, by title, with the size of its Brief, and the
/// opening line.
#[tauri::command]
pub fn list_games(state: State<'_, AppState>) -> GameList {
    GameList { dir: state.library.dir().display().to_string(), games: state.library.list(), opening: state.library.opening_line() }
}

/// One game's whole Brief: game card, cast, glossary and story.
#[tauri::command]
pub fn get_brief(state: State<'_, AppState>, id: String) -> Result<Brief, String> {
    state.library.brief(&id)
}

/// A game's cover light map: 240×320 bytes, row by row.
#[tauri::command]
pub fn get_cover(state: State<'_, AppState>, id: String) -> Result<Vec<u8>, String> {
    state.library.get_cover(&id)
}

/// Stores a cover light map and the settings it was made with.
#[tauri::command]
pub fn set_cover(state: State<'_, AppState>, id: String, data: Vec<u8>, settings: CoverSettings) -> Result<(), String> {
    state.library.set_cover(&id, &data, &settings)
}

/// Deletes a game's cover; fine when it has none.
#[tauri::command]
pub fn remove_cover(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.library.remove_cover(&id)
}

/// Copies a game folder the user picked into the library; returns the new
/// game id. Errors are sentences for the UI. Async (runs off the main thread),
/// so a slow copy does not freeze the window.
#[tauri::command(async)]
pub fn import_game(state: State<'_, AppState>, source: String) -> Result<String, String> {
    state.library.import(std::path::Path::new(&source))
}
