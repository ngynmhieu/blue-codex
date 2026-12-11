//! Blue Codex desktop app: the thin Tauri layer over `blue_codex_core`.
//! It opens the window, holds the shared state, registers the commands the UI
//! calls, and frees the GPU on exit. All feature logic lives in the core
//! crate. See backend/docs/backend_guidelines.md.
//!
//! - `state`: `AppState` (shared by all commands) and where files live
//! - `commands`: one file per feature with its `#[tauri::command]` fns and events

mod commands;
mod state;

use state::{app_paths, AppState};
use std::time::Duration;
use tauri::{Manager, RunEvent};

/// How long closing the app waits for llama-server to stop.
const EXIT_STOP_LIMIT: Duration = Duration::from_secs(3);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let exe = std::env::current_exe()?;
            let exe_dir = exe.parent().ok_or("executable has no parent directory")?;
            let dev_manifest = cfg!(debug_assertions).then(|| std::path::Path::new(env!("CARGO_MANIFEST_DIR")));
            let paths = app_paths(
                &app.path().resource_dir()?,
                &app.path().app_data_dir()?,
                exe_dir,
                dev_manifest,
            );
            app.manage(AppState::new(paths)?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::models::list_models,
            commands::models::set_model_file,
            commands::models::set_model_endpoint,
            commands::models::download_model,
            commands::models::load_model,
            commands::models::unload_model,
            commands::models::set_translator,
            commands::eval::run_eval,
            commands::eval::list_eval_runs,
            commands::eval::get_judging,
            commands::eval::save_rating,
            commands::eval::eval_summary,
            commands::eval::eval_running,
            commands::library::list_games,
            commands::library::get_brief,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|handle, event| {
        // Free the GPU before the process goes away; `stop` also aborts a load
        // in progress. Bounded so a stuck kill cannot hang shutdown: past the
        // limit the Job Object in SidecarSpawner kills llama-server with us.
        if matches!(event, RunEvent::ExitRequested { .. } | RunEvent::Exit)
            && let Some(state) = handle.try_state::<AppState>()
            && !tauri::async_runtime::block_on(state.runner.stop_within(EXIT_STOP_LIMIT))
        {
            eprintln!("blue-codex: llama-server did not stop within {EXIT_STOP_LIMIT:?}; leaving it to the job object");
        }
    });
}
