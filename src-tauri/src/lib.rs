pub mod commands;
pub mod eval;
pub mod llm;
pub mod models;
pub mod settings;
pub mod state;

use state::{app_paths, AppState};
use std::time::Duration;
use tauri::{Manager, RunEvent};

/// How long closing the app waits for llama-server to stop.
const EXIT_STOP_LIMIT: Duration = Duration::from_secs(3);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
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
            commands::list_models,
            commands::set_model_file,
            commands::set_model_endpoint,
            commands::download_model,
            commands::load_model,
            commands::unload_model,
            commands::set_translator,
            commands::run_eval,
            commands::list_eval_runs,
            commands::get_judging,
            commands::save_rating,
            commands::eval_summary,
            commands::eval_running,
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
