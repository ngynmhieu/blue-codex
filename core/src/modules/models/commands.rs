//! Tauri commands for the Models settings screen.
//! Errors are plain strings the UI shows next to what they concern.

use super::{download, normalize_endpoint, resolve, ModelConfig, ModelLocation, Role, SearchPaths};
use crate::app::state::AppState;
use crate::modules::settings::Settings;
use crate::shared::throttle::Throttle;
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

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum LocationKind {
    File,
    Endpoint,
    Missing,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ModelStatus {
    pub id: String,
    pub name: String,
    pub roles: Vec<Role>,
    pub location: LocationKind,
    /// File path or server URL; `None` when missing.
    pub detail: Option<String>,
    pub loaded: bool,
    pub is_translator: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct DownloadProgress {
    pub id: String,
    pub done: u64,
    pub total: Option<u64>,
}

/// Where each model is and whether it is loaded; `current` is the id of the
/// model whose local server is running.
pub fn model_statuses(
    configs: &[ModelConfig],
    settings: &Settings,
    paths: &SearchPaths,
    current: Option<&str>,
) -> Vec<ModelStatus> {
    configs
        .iter()
        .map(|cfg| {
            let (location, detail) = match resolve(cfg, settings, paths) {
                ModelLocation::File(p) => (LocationKind::File, Some(p.to_string_lossy().into_owned())),
                ModelLocation::Endpoint(url) => (LocationKind::Endpoint, Some(url)),
                ModelLocation::Missing => (LocationKind::Missing, None),
            };
            ModelStatus {
                id: cfg.id.clone(),
                name: cfg.name.clone(),
                roles: cfg.roles.clone(),
                location,
                detail,
                loaded: current == Some(cfg.id.as_str()),
                is_translator: settings.translator_model.as_deref() == Some(cfg.id.as_str()),
            }
        })
        .collect()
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

    fn cfg(id: &str, roles: Vec<Role>) -> ModelConfig {
        ModelConfig {
            id: id.into(),
            name: format!("Model {id}"),
            roles,
            hf_repo: Some("org/repo".into()),
            gguf_file: Some(format!("{id}.gguf")),
            n_ctx: 8192,
            n_gpu_layers: -1,
            extra_args: vec![],
            jinja: true,
            endpoint_url: None,
            request_extra: None,
        }
    }

    #[test]
    fn gpu_is_not_free_while_a_model_test_runs() {
        let running = AtomicBool::new(false);
        assert_eq!(gpu_free(&running), Ok(()));
        running.store(true, Ordering::SeqCst);
        assert_eq!(gpu_free(&running), Err("A model test is running.".to_string()));
    }

    #[test]
    fn model_statuses_reports_location_and_translator() {
        let tmp = tempfile::tempdir().unwrap();
        let app_models = tmp.path().join("Mô hình");
        std::fs::create_dir_all(&app_models).unwrap();
        std::fs::write(app_models.join("a.gguf"), b"x").unwrap();
        let paths = SearchPaths { app_models_dir: app_models.clone(), hf_cache_dirs: vec![] };

        let configs = vec![
            cfg("a", vec![Role::Builder, Role::Translator]),
            cfg("b", vec![Role::Translator]),
            cfg("c", vec![Role::Translator]),
        ];
        let mut settings = Settings::default();
        settings.model_endpoints.insert("b".into(), "http://192.168.1.5:8080".into());
        settings.translator_model = Some("b".into());

        let got = model_statuses(&configs, &settings, &paths, Some("a"));
        let a_path: PathBuf = app_models.join("a.gguf");
        assert_eq!(
            got,
            vec![
                ModelStatus {
                    id: "a".into(),
                    name: "Model a".into(),
                    roles: vec![Role::Builder, Role::Translator],
                    location: LocationKind::File,
                    detail: Some(a_path.to_string_lossy().into_owned()),
                    loaded: true,
                    is_translator: false,
                },
                ModelStatus {
                    id: "b".into(),
                    name: "Model b".into(),
                    roles: vec![Role::Translator],
                    location: LocationKind::Endpoint,
                    detail: Some("http://192.168.1.5:8080".into()),
                    loaded: false,
                    is_translator: true,
                },
                ModelStatus {
                    id: "c".into(),
                    name: "Model c".into(),
                    roles: vec![Role::Translator],
                    location: LocationKind::Missing,
                    detail: None,
                    loaded: false,
                    is_translator: false,
                },
            ]
        );

        let json = serde_json::to_value(&got[2]).unwrap();
        assert_eq!(json["location"], "missing");
        assert_eq!(json["roles"][0], "translator");
        assert_eq!(json["is_translator"], false);
    }
}
