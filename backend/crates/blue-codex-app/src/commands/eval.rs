//! Tauri commands for the blind translator test.
//! Errors are plain strings the UI shows next to what they concern.

use blue_codex_core::eval::{
    judging, rating_from_labels, run_models, run_stamp, summarize, AppModelHost, EvalRun, JudgeItem,
    LabelRating, ModelSummary,
};
use crate::state::AppState;
use blue_codex_core::models::Role;
use serde::Serialize;
use std::collections::BTreeMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::SystemTime;
use tauri::{AppHandle, Emitter, State};

pub const EVAL_PROGRESS_EVENT: &str = "eval-progress";
pub const EVAL_DONE_EVENT: &str = "eval-done";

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
    let lines = state.eval.load_lines()?;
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
    let lines = state.eval.load_lines()?;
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
