//! App state shared by the commands, and where its files live on disk.

use blue_codex_core::library::{games_dir, GameLibrary};
use blue_codex_core::play::Session;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};

/// Everything the commands share. Lives in Tauri's managed state.
pub struct AppState {
    pub library: GameLibrary,
    /// The open Play session, if any.
    play: Mutex<Option<Session>>,
}

impl AppState {
    pub fn new(paths: AppPaths) -> Self {
        Self { library: GameLibrary::new(paths.games_dir), play: Mutex::new(None) }
    }

    /// Held for the whole read, so reads and closing take turns.
    pub fn play(&self) -> MutexGuard<'_, Option<Session>> {
        self.play.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// Where Blue Codex keeps the user's files.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AppPaths {
    /// One folder per game, each with its Brief.
    pub games_dir: PathBuf,
}

/// `app_data_dir` is `%APPDATA%\dev.hieu.bluecodex`.
pub fn app_paths(app_data_dir: &Path) -> AppPaths {
    AppPaths { games_dir: games_dir(app_data_dir) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn games_live_in_the_app_data_folder() {
        let data = Path::new("C:/Users/x/AppData/Roaming/Dữ liệu");
        assert_eq!(app_paths(data).games_dir, data.join("games"));
    }
}
