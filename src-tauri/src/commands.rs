//! Tauri commands for the Models settings screen. Errors are plain strings
//! the UI shows next to the model they concern.

use crate::models::{self, resolve, ModelConfig, ModelLocation, Role, SearchPaths};
use crate::settings::Settings;
use crate::state::{AppState, Throttle};
use serde::Serialize;
use std::path::PathBuf;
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

/// `None` or a blank URL removes the override.
#[tauri::command]
pub fn set_model_endpoint(state: State<'_, AppState>, id: String, url: Option<String>) -> Result<(), String> {
    state.config(&id)?;
    let url = url.map(|u| u.trim().to_string()).filter(|u| !u.is_empty());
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
    let path = models::download(&cfg, &state.paths.app_models_dir, HF_BASE_URL, |done, total| {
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

/// Starts the model's server (or switches to its endpoint).
#[tauri::command]
pub async fn load_model(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let cfg = state.config(&id)?;
    let loc = resolve(cfg, &state.settings(), &state.search);
    state.runner.ensure(cfg, &loc).await.map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn unload_model(state: State<'_, AppState>) -> Result<(), String> {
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
    use std::path::PathBuf;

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
            endpoint_url: None,
            request_extra: None,
        }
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

    /// Loads Qwen on the real GPU and translates two lines through the strict
    /// json_schema path:
    /// `cargo test --manifest-path src-tauri/Cargo.toml real_translate_smoke -- --ignored --nocapture`
    #[tokio::test]
    #[ignore]
    async fn real_translate_smoke() {
        use crate::llm::{translate_lines, CharacterNote, LineIn, OpenAiCompatible, TranslationContext};
        use crate::models::{ModelRunner, SidecarSpawner, DEFAULT_HEALTH_TIMEOUT};
        use std::sync::Arc;

        let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let bin = manifest.join("binaries");
        let configs = crate::models::load_configs(&manifest.join("..").join("models")).unwrap();
        let qwen = configs.into_iter().find(|c| c.id == "qwen3.8-27b").unwrap();
        let paths = SearchPaths::from_env(std::env::temp_dir().join("blue-codex-none"));
        let loc = resolve(&qwen, &Settings::default(), &paths);
        println!("location: {loc:?}");

        let spawner = SidecarSpawner::new(bin.join("llama-server-x86_64-pc-windows-msvc.exe"), bin);
        let runner = ModelRunner::new(Arc::new(spawner), DEFAULT_HEALTH_TIMEOUT);
        let started = Instant::now();
        let ep = runner.ensure(&qwen, &loc).await.unwrap_or_else(|e| panic!("{e}"));
        println!("healthy in {:.1}s at {}", started.elapsed().as_secs_f64(), ep.base_url);

        let ctx = TranslationContext {
            game_card: "A medieval war story. Two childhood friends drift apart.".into(),
            characters: vec![
                CharacterNote { name: "Delita".into(), description: "Ramza's childhood friend, a commoner.".into(), addresses: vec![] },
                CharacterNote { name: "Ramza".into(), description: "Youngest son of a noble house.".into(), addresses: vec![] },
            ],
            scene_summary: "Delita confronts Ramza after a tragedy.".into(),
            ..Default::default()
        };
        let lines = vec![
            LineIn { id: "l1".into(), speaker: Some("Delita".into()), text: "Thou art a fool, Ramza.".into() },
            LineIn { id: "l2".into(), speaker: Some("Ramza".into()), text: "Delita, wait!".into() },
        ];
        let llm = OpenAiCompatible::new(ep.base_url.clone(), qwen.id.clone(), qwen.request_extra.clone());
        let translating = Instant::now();
        let result = translate_lines(&llm, &ctx, &lines).await;
        println!("translated in {:.1}s", translating.elapsed().as_secs_f64());
        runner.stop().await;

        let glosses = result.unwrap_or_else(|e| panic!("{e}"));
        assert_eq!(glosses.len(), 2);
        let vietnamese = |s: &str| s.chars().any(|c| "ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ".contains(c.to_lowercase().next().unwrap()));
        for g in &glosses {
            let g = g.as_ref().unwrap_or_else(|e| panic!("{e}"));
            println!("{} [{}] {}", g.id, g.speaker.as_deref().unwrap_or("-"), g.vi);
            assert!(vietnamese(&g.vi), "not Vietnamese: {}", g.vi);
        }
    }
}
