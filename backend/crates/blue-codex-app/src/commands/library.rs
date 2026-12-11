//! Tauri commands for the Library: the user's games and their Briefs.
//! Read-only for now (ADR-0019). Errors are sentences the UI shows as is.

use crate::state::AppState;
use blue_codex_core::library::{Brief, GameSummary};
use serde::Serialize;
use tauri::State;

#[derive(Debug, Clone, Serialize)]
pub struct GameList {
    /// The games folder, shown when it is empty so the user knows where to
    /// put a game.
    pub dir: String,
    pub games: Vec<GameSummary>,
}

/// Every game in the games folder, by title, with the size of its Brief.
#[tauri::command]
pub fn list_games(state: State<'_, AppState>) -> GameList {
    GameList { dir: state.library.dir().display().to_string(), games: state.library.list() }
}

/// One game's whole Brief: game card, cast, glossary and story.
#[tauri::command]
pub fn get_brief(state: State<'_, AppState>, id: String) -> Result<Brief, String> {
    state.library.brief(&id)
}
