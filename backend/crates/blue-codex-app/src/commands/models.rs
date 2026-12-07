//! Tauri commands for the Models settings screen.
//! Errors are plain strings the UI shows next to what they concern.

use crate::state::AppState;
use blue_codex_core::models::{download, model_statuses, normalize_endpoint, resolve, ModelStatus, Role};
use blue_codex_core::util::throttle::Throttle;
use serde::Serialize;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, State};

const HF_BASE_URL: &str = "https://huggingface.co";
/// At most ~5 progress events per second, plus a final one.
const PROGRESS_INTERVAL: Duration = Duration::from_millis(200);
pub const DOWNLOAD_EVENT: &str = "model-download";

#[derive(Debug, Clone, Serialize)]
pub struct DownloadProgress {
    pub id: String,
    pub done: u64,
    pub total: Option<u64>,
}

#[tauri::command]
pub fn list_models(state: State<'_, AppState>) -> Vec<ModelStatus> {
    model_statuses(&state.configs, &state.settings(), &state.search, state.runner.current().as_deref())
}

#[tauri::command]
pub fn set_model_file(state: State<'_, AppState>, id: String, path: PathBuf) -> Result<(), String> {
    state.config(&id)?;
    if !path.is_file() {
        return Err(format!("{} is not a file", path.display()));
    }
    state.update_settings(|s| {
        s.model_files.insert(id, path);
    })
}

/// `None` or a blank URL removes the override. The URL is stored as the
/// server's base address (see `normalize_endpoint`).
#[tauri::command]
pub fn set_model_endpoint(state: State<'_, AppState>, id: String, url: Option<String>) -> Result<(), String> {
    state.config(&id)?;
    let url = url.as_deref().and_then(normalize_endpoint);
    if let Some(u) = &url
        && !(u.starts_with("http://") || u.starts_with("https://"))
    {
        return Err(format!("{u} is not an http:// or https:// address"));
    }
    state.update_settings(|s| match url {
        Some(u) => {
            s.model_endpoints.insert(id, u);
        }
        None => {
            s.model_endpoints.remove(&id);
        }
    })
}

/// Downloads into the app models folder, emitting `model-download` progress.
#[tauri::command]
pub async fn download_model(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<(), String> {
    let cfg = state.config(&id)?.clone();
    let _guard = state.downloads.begin(&id)?;
    let emit = |done: u64, total: Option<u64>| {
        let _ = app.emit(DOWNLOAD_EVENT, DownloadProgress { id: id.clone(), done, total });
    };
    let throttle = Mutex::new(Throttle::new(PROGRESS_INTERVAL));
    let path = download(&cfg, &state.paths.app_models_dir, HF_BASE_URL, |done, total| {
        if throttle.lock().unwrap().ready(Instant::now()) {
            emit(done, total);
        }
    })
    .await
    .map_err(|e| e.to_string())?;
    let size = tokio::fs::metadata(&path).await.map(|m| m.len()).ok();
    emit(size.unwrap_or(0), size);
    Ok(())
}

/// The model test owns the GPU while it runs: loading or unloading would
/// kill its server mid-run.
fn gpu_free(eval_running: &AtomicBool) -> Result<(), String> {
    if eval_running.load(Ordering::SeqCst) {
        return Err("A model test is running.".into());
    }
    Ok(())
}

/// Starts the model's server (or switches to its endpoint).
#[tauri::command]
pub async fn load_model(state: State<'_, AppState>, id: String) -> Result<(), String> {
    gpu_free(&state.eval_running)?;
    let cfg = state.config(&id)?;
    let loc = resolve(cfg, &state.settings(), &state.search);
    state.runner.ensure(cfg, &loc).await.map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn unload_model(state: State<'_, AppState>) -> Result<(), String> {
    gpu_free(&state.eval_running)?;
    state.runner.stop().await;
    Ok(())
}

#[tauri::command]
pub fn set_translator(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let cfg = state.config(&id)?;
    if !cfg.roles.contains(&Role::Translator) {
        return Err(format!("{} cannot translate", cfg.name));
    }
    state.update_settings(|s| s.translator_model = Some(id))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gpu_is_not_free_while_a_model_test_runs() {
        let running = AtomicBool::new(false);
        assert_eq!(gpu_free(&running), Ok(()));
        running.store(true, Ordering::SeqCst);
        assert_eq!(gpu_free(&running), Err("A model test is running.".to_string()));
    }

}

// END
