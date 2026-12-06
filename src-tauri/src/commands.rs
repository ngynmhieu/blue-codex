//! Tauri commands for the Models settings screen and the translator test.
//! Errors are plain strings the UI shows next to what they concern.

use crate::eval::{
    judging, load_fixture, rating_from_labels, run_models, run_stamp, summarize, AppModelHost, EvalRun, JudgeItem,
    LabelRating, ModelSummary,
};
use crate::models::{self, resolve, ModelConfig, ModelLocation, Role, SearchPaths};
use crate::settings::Settings;
use crate::state::{AppState, Throttle};
use serde::Serialize;
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime};
use tauri::{AppHandle, Emitter, State};

const HF_BASE_URL: &str = "https://huggingface.co";
/// At most ~5 progress events per second, plus a final one.
const PROGRESS_INTERVAL: Duration = Duration::from_millis(200);
pub const DOWNLOAD_EVENT: &str = "model-download";
pub const EVAL_PROGRESS_EVENT: &str = "eval-progress";
pub const EVAL_DONE_EVENT: &str = "eval-done";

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

#[derive(Debug, Clone, Serialize)]
pub struct EvalProgress {
    pub model_id: String,
    pub done: usize,
    pub total: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct EvalDone {
    pub run_id: String,
    /// Set when the run could not be saved.
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct EvalRunInfo {
    pub id: String,
    pub created: String,
    pub lines: usize,
    pub judged: usize,
}

/// Clears the running flag however the run ends.
struct EvalRunning(Arc<AtomicBool>);

impl Drop for EvalRunning {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

/// Starts the translator test in the background and returns its run id at
/// once. Emits `eval-progress` per line and `eval-done` when the run is saved.
#[tauri::command]
pub fn run_eval(app: AppHandle, state: State<'_, AppState>, models: Vec<String>) -> Result<String, String> {
    if models.is_empty() {
        return Err("Choose at least one model.".into());
    }
    for (i, id) in models.iter().enumerate() {
        let cfg = state.config(id)?;
        if !cfg.roles.contains(&Role::Translator) {
            return Err(format!("{} cannot translate", cfg.name));
        }
        if models[..i].contains(id) {
            return Err(format!("{} is listed twice", cfg.name));
        }
    }
    let fixture = state.eval.fixture_path();
    let lines = load_fixture(&fixture).map_err(|e| format!("The test lines could not be read: {e}"))?;
    if state.eval_running.swap(true, Ordering::SeqCst) {
        return Err("A model test is already running.".into());
    }
    let running = EvalRunning(state.eval_running.clone());
    let (id, created) = run_stamp(SystemTime::now());
    let host = AppModelHost {
        configs: state.configs.clone(),
        settings: state.settings(),
        search: state.search.clone(),
        runner: state.runner.clone(),
    };
    let store = state.eval.clone();
    let run_id = id.clone();
    tauri::async_runtime::spawn(async move {
        let outputs = run_models(&host, &lines, &models, |model_id, done, total| {
            let _ = app.emit(EVAL_PROGRESS_EVENT, EvalProgress { model_id: model_id.to_string(), done, total });
        })
        .await;
        let run = EvalRun { id, created, models, outputs };
        let error = store.save_run(&run).err();
        drop(running);
        let _ = app.emit(EVAL_DONE_EVENT, EvalDone { run_id: run.id, error });
    });
    Ok(run_id)
}

/// Saved runs, newest first, with how many lines are judged.
#[tauri::command]
pub fn list_eval_runs(state: State<'_, AppState>) -> Vec<EvalRunInfo> {
    state
        .eval
        .list_runs()
        .into_iter()
        .filter_map(|id| {
            let run = state.eval.load_run(&id).ok()?;
            let ratings = state.eval.load_ratings(&id).unwrap_or_default();
            let mut lines: Vec<&str> = run.outputs.iter().map(|o| o.line_id.as_str()).collect();
            lines.sort_unstable();
            lines.dedup();
            let judged = lines.iter().filter(|l| ratings.contains_key(**l)).count();
            Some(EvalRunInfo { id: run.id.clone(), created: run.created.clone(), lines: lines.len(), judged })
        })
        .collect()
}

/// The run's lines with outputs in blind order, labelled A, B, C. Model ids
/// never leave Rust until the results.
#[tauri::command]
pub fn get_judging(state: State<'_, AppState>, run_id: String) -> Result<Vec<JudgeItem>, String> {
    let run = state.eval.load_run(&run_id)?;
    let lines = load_fixture(&state.eval.fixture_path()).map_err(|e| e.to_string())?;
    Ok(judging(&run, &lines, &state.eval.load_ratings(&run_id)?))
}

/// Saves one line's scores (label → 0..=3) and best label, mapped back to
/// model ids.
#[tauri::command]
pub fn save_rating(
    state: State<'_, AppState>,
    run_id: String,
    line_id: String,
    scores: BTreeMap<String, u8>,
    best: Option<String>,
) -> Result<(), String> {
    static SAVING: Mutex<()> = Mutex::new(());
    let _one_at_a_time = SAVING.lock().unwrap_or_else(|e| e.into_inner());
    let run = state.eval.load_run(&run_id)?;
    let rating = rating_from_labels(&run, &line_id, &LabelRating { scores, best })?;
    let mut ratings = state.eval.load_ratings(&run_id)?;
    ratings.insert(line_id, rating);
    state.eval.save_ratings(&run_id, &ratings)
}

/// Whether a model test is running (it owns the GPU until it ends).
#[tauri::command]
pub fn eval_running(state: State<'_, AppState>) -> bool {
    state.eval_running.load(Ordering::SeqCst)
}

#[tauri::command]
pub fn eval_summary(state: State<'_, AppState>, run_id: String) -> Result<Vec<ModelSummary>, String> {
    let run = state.eval.load_run(&run_id)?;
    Ok(summarize(&run, &state.eval.load_ratings(&run_id)?))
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

    /// Starts Qwen the way TranslateGemma is configured (no `--jinja`,
    /// `--chat-template gemma`) and checks llama.cpp renders the built-in gemma
    /// template and still honours the strict json_schema request:
    /// `cargo test --manifest-path src-tauri/Cargo.toml real_builtin_gemma_template -- --ignored --nocapture`
    #[tokio::test]
    #[ignore]
    async fn real_builtin_gemma_template() {
        use crate::llm::{translate_lines, LineIn, OpenAiCompatible, TranslationContext};
        use crate::models::{ModelRunner, SidecarSpawner, DEFAULT_HEALTH_TIMEOUT};
        use std::sync::Arc;

        let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let bin = manifest.join("binaries");
        let configs = crate::models::load_configs(&manifest.join("..").join("models")).unwrap();
        let gemma = configs.iter().find(|c| c.id == "translategemma-12b").unwrap();
        let qwen = configs.iter().find(|c| c.id == "qwen3.8-27b").unwrap();
        // Qwen's weights with TranslateGemma's template settings.
        let cfg = ModelConfig { jinja: gemma.jinja, extra_args: gemma.extra_args.clone(), request_extra: None, ..qwen.clone() };
        assert!(!cfg.jinja);
        let paths = SearchPaths::from_env(std::env::temp_dir().join("blue-codex-none"));
        let loc = resolve(qwen, &Settings::default(), &paths);
        let spawner = SidecarSpawner::new(bin.join("llama-server-x86_64-pc-windows-msvc.exe"), bin);
        let runner = ModelRunner::new(Arc::new(spawner), DEFAULT_HEALTH_TIMEOUT);
        let ep = runner.ensure(&cfg, &loc).await.unwrap_or_else(|e| panic!("{e}"));

        let rendered: serde_json::Value = reqwest::Client::new()
            .post(format!("{}/apply-template", ep.base_url))
            .json(&serde_json::json!({ "messages": [
                { "role": "system", "content": "SYSTEM-MARKER be brief" },
                { "role": "user", "content": "USER-MARKER hello" }
            ]}))
            .send()
            .await
            .unwrap()
            .json()
            .await
            .unwrap();
        let prompt = rendered["prompt"].as_str().unwrap_or_default().to_string();
        println!("rendered prompt: {prompt:?}");

        let llm = OpenAiCompatible::new(ep.base_url.clone(), cfg.id.clone(), None);
        let ctx = TranslationContext { scene_summary: "Two friends part at a gate.".into(), ..Default::default() };
        let lines = vec![LineIn { id: "t1".into(), speaker: Some("Ramza".into()), text: "Farewell, my friend.".into() }];
        let started = Instant::now();
        let result = translate_lines(&llm, &ctx, &lines).await;
        println!("translate_lines in {:.1}s: {result:?}", started.elapsed().as_secs_f64());
        runner.stop().await;

        assert!(prompt.contains("<start_of_turn>user"), "{prompt}");
        assert!(prompt.contains("SYSTEM-MARKER") && prompt.contains("USER-MARKER"), "{prompt}");
        let glosses = result.unwrap_or_else(|e| panic!("{e}"));
        assert!(glosses[0].is_ok(), "{:?}", glosses[0]);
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
