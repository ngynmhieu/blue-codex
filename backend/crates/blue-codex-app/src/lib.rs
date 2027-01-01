//! Blue Codex desktop app: the thin Tauri layer over `blue_codex_core`.
//! It opens the window, holds the shared state and registers the commands the
//! UI calls. All feature logic lives in the core crate. See
//! backend/docs/backend_guidelines.md.
//!
//! - `state`: `AppState` (shared by all commands) and where files live
//! - `commands`: one file per feature with its `#[tauri::command]` fns and events

mod commands;
mod state;

use state::{app_paths, AppState};
use tauri::Manager;
use tauri::webview::{PermissionKind, PermissionResponse};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        // The capture card is a camera and a microphone to the window. The app
        // answers itself, so no question pops up over the game (ADR-0029).
        .on_permission_request(|_, kind| match kind {
            PermissionKind::Camera | PermissionKind::Microphone => PermissionResponse::Allow,
            _ => PermissionResponse::Default,
        })
        .setup(|app| {
            app.manage(AppState::new(app_paths(&app.path().app_data_dir()?)));
            app.manage(commands::update::Found::default());
            app.manage(commands::update::Ready::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::library::list_games,
            commands::library::get_brief,
            commands::library::get_cover,
            commands::library::set_cover,
            commands::library::remove_cover,
            commands::library::import_game,
            commands::play::check_play,
            commands::play::open_play,
            commands::play::update_game_text,
            commands::play::read_picture,
            commands::play::close_play,
            commands::lookup::translate_area,
            commands::lookup::cancel_lookup,
            commands::lookup::translation_model,
            commands::update::check_update,
            commands::update::download_update,
            commands::update::install_update,
            #[cfg(debug_assertions)]
            commands::play::open_fake_game,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
