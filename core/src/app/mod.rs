//! The app shell: builds Tauri, registers every module's commands, and frees
//! the GPU on exit. Feature logic lives in `crate::modules`.

pub mod state;

use crate::modules::{eval, models};
use state::{app_paths, AppState};
use std::time::Duration;
use tauri::{Manager, RunEvent};

/// How long closing the app waits for llama-server to stop.
const EXIT_STOP_LIMIT: Duration = Duration::from_secs(3);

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
            models::commands::list_models,
            models::commands::set_model_file,
            models::commands::set_model_endpoint,
            models::commands::download_model,
            models::commands::load_model,
            models::commands::unload_model,
            models::commands::set_translator,
            eval::commands::run_eval,
            eval::commands::list_eval_runs,
            eval::commands::get_judging,
            eval::commands::save_rating,
            eval::commands::eval_summary,
            eval::commands::eval_running,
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
