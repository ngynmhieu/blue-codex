//! The side-by-side translator test: run the fixture through each translator
//! model, judge the outputs blind, and compare.

pub mod commands;
pub mod fixture;
pub mod run;
pub mod score;

pub use fixture::{load_fixture, EvalLine, FixtureError, LineKind};
pub use run::{is_run_id, run_models, run_stamp, EvalOutput, EvalRun, ModelHost};
pub use score::{blind_order, judging, rating_from_labels, summarize, JudgeItem, LabelRating, LineRating, ModelSummary, Ratings};

use crate::modules::llm::{LlmProvider, OpenAiCompatible};
use crate::modules::models::{resolve, ModelConfig, ModelRunner, SearchPaths};
use crate::modules::settings::Settings;
use async_trait::async_trait;
use std::path::{Path, PathBuf};
use std::sync::Arc;

pub const FIXTURE_FILE: &str = "fft-30.jsonl";

/// The fixture and runs live in the app data folder in every build, never in
/// the (OneDrive-synced) source tree.
pub fn eval_dir(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("eval")
}

/// Where runs and their ratings are saved under the eval dir.
pub struct EvalStore {
    dir: PathBuf,
}

impl EvalStore {
    pub fn new(eval_dir: PathBuf) -> Self {
        Self { dir: eval_dir }
    }

    pub fn fixture_path(&self) -> PathBuf {
        self.dir.join(FIXTURE_FILE)
    }

    /// The fixture's lines, with an error the UI can show as is.
    pub fn load_lines(&self) -> Result<Vec<EvalLine>, String> {
        let path = self.fixture_path();
        load_fixture(&path).map_err(|e| match e {
            FixtureError::Io { source, .. } if source.kind() == std::io::ErrorKind::NotFound => {
                format!("The test lines are missing. Put {FIXTURE_FILE} at {}", path.display())
            }
            e => format!("The test lines could not be read: {e}"),
        })
    }

    fn runs_dir(&self) -> PathBuf {
        self.dir.join("runs")
    }

    fn run_path(&self, id: &str) -> Result<PathBuf, String> {
        if !is_run_id(id) {
            return Err(format!("not a run id: {id}"));
        }
        Ok(self.runs_dir().join(format!("{id}.json")))
    }

    fn ratings_path(&self, id: &str) -> Result<PathBuf, String> {
        Ok(self.run_path(id)?.with_extension("ratings.json"))
    }

    pub fn save_run(&self, run: &EvalRun) -> Result<(), String> {
        write_atomic(&self.run_path(&run.id)?, run)
    }

    pub fn load_run(&self, id: &str) -> Result<EvalRun, String> {
        let path = self.run_path(id)?;
        let text = std::fs::read_to_string(&path).map_err(|e| format!("cannot read {}: {e}", path.display()))?;
        serde_json::from_str(&text).map_err(|e| format!("{} is not a valid run: {e}", path.display()))
    }

    /// No file yet means nothing rated.
    pub fn load_ratings(&self, id: &str) -> Result<Ratings, String> {
        let path = self.ratings_path(id)?;
        match std::fs::read_to_string(&path) {
            Ok(text) => serde_json::from_str(&text).map_err(|e| format!("{} is not valid: {e}", path.display())),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Ratings::new()),
            Err(e) => Err(format!("cannot read {}: {e}", path.display())),
        }
    }

    pub fn save_ratings(&self, id: &str, ratings: &Ratings) -> Result<(), String> {
        write_atomic(&self.ratings_path(id)?, ratings)
    }

    /// Saved run ids, newest first.
    pub fn list_runs(&self) -> Vec<String> {
        let Ok(entries) = std::fs::read_dir(self.runs_dir()) else { return vec![] };
        let mut ids: Vec<String> = entries
            .filter_map(|e| e.ok()?.file_name().into_string().ok())
            .filter_map(|name| name.strip_suffix(".json").map(str::to_string))
            .filter(|id| is_run_id(id))
            .collect();
        ids.sort_unstable_by(|a, b| b.cmp(a));
        ids
    }
}

fn write_atomic(path: &Path, value: &impl serde::Serialize) -> Result<(), String> {
    crate::shared::fs::write_atomic(path, value).map_err(|e| format!("cannot write {}: {e}", path.display()))
}

/// The real host: finds the model, starts it on the GPU (stopping whatever
/// ran before) and talks to it over the OpenAI-compatible API.
pub struct AppModelHost {
    pub configs: Vec<ModelConfig>,
    pub settings: Settings,
    pub search: SearchPaths,
    pub runner: Arc<ModelRunner>,
}

#[async_trait]
impl ModelHost for AppModelHost {
    async fn provider_for(&self, model_id: &str) -> Result<Box<dyn LlmProvider>, String> {
        let cfg = self.configs.iter().find(|c| c.id == model_id).ok_or_else(|| format!("unknown model {model_id}"))?;
        let loc = resolve(cfg, &self.settings, &self.search);
        let ep = self.runner.ensure(cfg, &loc).await.map_err(|e| e.to_string())?;
        Ok(Box::new(OpenAiCompatible::new(ep.base_url, ep.model_id, cfg.request_extra.clone())))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn eval_dir_is_in_app_data() {
        let data = Path::new("C:/Users/Hiếu/AppData/Roaming/dev.hieu.bluecodex");
        assert_eq!(eval_dir(data), data.join("eval"));
    }

    #[test]
    fn missing_fixture_says_where_to_put_it() {
        let tmp = tempfile::tempdir().unwrap();
        let store = EvalStore::new(tmp.path().join("Dữ liệu").join("eval"));
        let want = tmp.path().join("Dữ liệu").join("eval").join("fft-30.jsonl");
        assert_eq!(
            store.load_lines().unwrap_err(),
            format!("The test lines are missing. Put fft-30.jsonl at {}", want.display())
        );

        std::fs::create_dir_all(want.parent().unwrap()).unwrap();
        std::fs::write(&want, "{ not json").unwrap();
        assert!(store.load_lines().unwrap_err().starts_with("The test lines could not be read: "));
    }

    #[test]
    fn store_saves_runs_and_ratings_and_lists_newest_first() {
        let tmp = tempfile::tempdir().unwrap();
        let store = EvalStore::new(tmp.path().join("Đánh giá"));
        assert_eq!(store.list_runs(), Vec::<String>::new());

        let run = |id: &str| EvalRun { id: id.into(), created: "c".into(), models: vec!["m".into()], outputs: vec![] };
        store.save_run(&run("20261206-100000-000")).unwrap();
        store.save_run(&run("20261207-090000-000")).unwrap();
        assert_eq!(store.load_run("20261206-100000-000").unwrap(), run("20261206-100000-000"));
        assert_eq!(store.list_runs(), ["20261207-090000-000", "20261206-100000-000"]);

        let id = "20261206-100000-000";
        assert_eq!(store.load_ratings(id).unwrap(), Ratings::new());
        let mut ratings = Ratings::new();
        ratings.insert("l1".into(), LineRating { scores: [("m".to_string(), 2)].into_iter().collect(), best: Some("m".into()) });
        store.save_ratings(id, &ratings).unwrap();
        ratings.get_mut("l1").unwrap().scores.insert("m".into(), 3);
        store.save_ratings(id, &ratings).unwrap();
        assert_eq!(store.load_ratings(id).unwrap(), ratings);
        assert_eq!(store.list_runs().len(), 2, "ratings files are not runs");
        let leftovers: Vec<_> = std::fs::read_dir(tmp.path().join("Đánh giá").join("runs"))
            .unwrap()
            .filter_map(|e| e.ok()?.file_name().into_string().ok())
            .filter(|n| n.ends_with(".tmp"))
            .collect();
        assert!(leftovers.is_empty(), "{leftovers:?}");

        assert!(store.load_run("..\\settings").is_err());
    }

    /// Runs the first fixture line through Qwen on the real GPU with the
    /// production host. Prints only timing, never game text:
    /// `cargo test --manifest-path backend/Cargo.toml real_eval_one_line -- --ignored --nocapture`
    #[tokio::test]
    #[ignore]
    async fn real_eval_one_line() {
        use crate::modules::models::{SidecarSpawner, DEFAULT_HEALTH_TIMEOUT};
        let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let bin = manifest.join("binaries");
        let app_data = PathBuf::from(std::env::var_os("APPDATA").expect("APPDATA")).join("dev.hieu.bluecodex");
        let store = EvalStore::new(eval_dir(&app_data));
        let lines = load_fixture(&store.fixture_path()).unwrap();
        let spawner = SidecarSpawner::new(bin.join("llama-server-x86_64-pc-windows-msvc.exe"), bin);
        let runner = Arc::new(ModelRunner::new(Arc::new(spawner), DEFAULT_HEALTH_TIMEOUT));
        let host = AppModelHost {
            configs: crate::modules::models::load_configs(&manifest.join("..").join("models")).unwrap(),
            settings: Settings::default(),
            search: SearchPaths::from_env(std::env::temp_dir().join("blue-codex-none")),
            runner: runner.clone(),
        };
        let started = std::time::Instant::now();
        let out = run_models(&host, &lines[..1], &["qwen3.8-27b".to_string()], |_, _, _| {}).await;
        let total = started.elapsed();
        runner.stop().await;

        let o = &out[0];
        println!("line {}: {} ms for the line, {:.1}s with model load; ok={}", o.line_id, o.ms, total.as_secs_f64(), o.vi.is_some());
        assert!(o.error.is_none(), "{:?}", o.error);
        assert!(o.ms > 0);
    }
}
