//! App state shared by the commands, and where its files live on disk.

use crate::modules::eval::{eval_dir, EvalStore};
use crate::modules::models::{load_configs, ConfigError, ModelConfig, ModelRunner, SearchPaths, SidecarSpawner, DEFAULT_HEALTH_TIMEOUT};
use crate::modules::settings::Settings;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};

/// Everything the commands share. Lives in Tauri's managed state.
pub struct AppState {
    pub configs: Vec<ModelConfig>,
    pub paths: AppPaths,
    pub search: SearchPaths,
    pub settings: Mutex<Settings>,
    pub runner: Arc<ModelRunner>,
    pub downloads: Downloads,
    pub eval: Arc<EvalStore>,
    /// Set while a translator test runs; one at a time.
    pub eval_running: Arc<AtomicBool>,
}

impl AppState {
    /// Loads the model configs and settings, and prepares (but does not start)
    /// the `llama-server` sidecar.
    pub fn new(paths: AppPaths) -> Result<Self, ConfigError> {
        let configs = load_configs(&paths.configs_dir)?;
        let settings = Settings::load(&paths.settings_file);
        let spawner = SidecarSpawner::new(paths.sidecar_exe.clone(), paths.dll_dir.clone());
        Ok(Self {
            configs,
            search: SearchPaths::from_env(paths.app_models_dir.clone()),
            settings: Mutex::new(settings),
            runner: Arc::new(ModelRunner::new(Arc::new(spawner), DEFAULT_HEALTH_TIMEOUT)),
            downloads: Downloads::default(),
            eval: Arc::new(EvalStore::new(paths.eval_dir.clone())),
            eval_running: Arc::new(AtomicBool::new(false)),
            paths,
        })
    }

    pub fn config(&self, id: &str) -> Result<&ModelConfig, String> {
        self.configs.iter().find(|c| c.id == id).ok_or_else(|| format!("unknown model: {id}"))
    }

    pub fn settings(&self) -> Settings {
        self.settings.lock().unwrap().clone()
    }

    /// Changes the settings and writes them to disk; memory and disk stay in step.
    pub fn update_settings(&self, change: impl FnOnce(&mut Settings)) -> Result<(), String> {
        let mut settings = self.settings.lock().unwrap();
        let mut next = settings.clone();
        change(&mut next);
        next.save(&self.paths.settings_file)
            .map_err(|e| format!("could not save settings to {}: {e}", self.paths.settings_file.display()))?;
        *settings = next;
        Ok(())
    }
}

/// Where Blue Codex finds its model configs, sidecar and user files.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AppPaths {
    pub configs_dir: PathBuf,
    pub app_models_dir: PathBuf,
    pub settings_file: PathBuf,
    pub sidecar_exe: PathBuf,
    pub dll_dir: PathBuf,
    /// The translator test's fixture and runs.
    pub eval_dir: PathBuf,
}

/// `dev_manifest_dir` is `CARGO_MANIFEST_DIR` in debug builds: used when the
/// bundled resources are not next to the executable.
pub fn app_paths(
    resource_dir: &Path,
    app_data_dir: &Path,
    exe_dir: &Path,
    dev_manifest_dir: Option<&Path>,
) -> AppPaths {
    let bundled_configs = resource_dir.join("models");
    let configs_dir = match dev_manifest_dir {
        Some(dev) if !bundled_configs.is_dir() => dev.join("..").join("models"),
        _ => bundled_configs,
    };
    let dll_dir = match dev_manifest_dir {
        Some(dev) if !resource_dir.join("llama.dll").is_file() => dev.join("binaries"),
        _ => resource_dir.to_path_buf(),
    };
    AppPaths {
        configs_dir,
        app_models_dir: app_data_dir.join("models"),
        settings_file: app_data_dir.join("settings.json"),
        sidecar_exe: exe_dir.join("llama-server.exe"),
        dll_dir,
        eval_dir: eval_dir(app_data_dir),
    }
}

/// Ids of models being downloaded; at most one download per model.
#[derive(Debug, Default)]
pub struct Downloads {
    active: Mutex<HashSet<String>>,
}

#[derive(Debug)]
pub struct DownloadGuard<'a> {
    downloads: &'a Downloads,
    id: String,
}

impl Downloads {
    /// Marks `id` as downloading until the guard drops.
    pub fn begin(&self, id: &str) -> Result<DownloadGuard<'_>, String> {
        if !self.active.lock().unwrap().insert(id.to_string()) {
            return Err(format!("{id} is already downloading"));
        }
        Ok(DownloadGuard { downloads: self, id: id.to_string() })
    }
}

impl Drop for DownloadGuard<'_> {
    fn drop(&mut self) {
        self.downloads.active.lock().unwrap().remove(&self.id);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn app_paths_uses_bundled_resources_when_present() {
        let tmp = tempfile::tempdir().unwrap();
        let res = tmp.path().join("Blue Codex");
        std::fs::create_dir_all(res.join("models")).unwrap();
        std::fs::write(res.join("llama.dll"), b"x").unwrap();
        let data = tmp.path().join("Dữ liệu");
        let dev = tmp.path().join("core");

        let p = app_paths(&res, &data, &res, Some(&dev));
        assert_eq!(
            p,
            AppPaths {
                configs_dir: res.join("models"),
                app_models_dir: data.join("models"),
                settings_file: data.join("settings.json"),
                sidecar_exe: res.join("llama-server.exe"),
                dll_dir: res.clone(),
                eval_dir: data.join("eval"),
            }
        );
    }

    #[test]
    fn app_paths_falls_back_to_source_tree_in_debug() {
        let tmp = tempfile::tempdir().unwrap();
        let res = tmp.path().join("target").join("debug");
        std::fs::create_dir_all(&res).unwrap();
        let data = tmp.path().join("data");
        let dev = tmp.path().join("core");

        let p = app_paths(&res, &data, &res, Some(&dev));
        assert_eq!(p.configs_dir, dev.join("..").join("models"));
        assert_eq!(p.dll_dir, dev.join("binaries"));
        assert_eq!(p.sidecar_exe, res.join("llama-server.exe"));
        assert_eq!(p.eval_dir, data.join("eval"), "eval data never lives in the source tree");

        let release = app_paths(&res, &data, &res, None);
        assert_eq!(release.configs_dir, res.join("models"));
        assert_eq!(release.dll_dir, res);
        assert_eq!(release.eval_dir, data.join("eval"));
    }

    #[test]
    fn one_download_per_model() {
        let d = Downloads::default();
        let first = d.begin("qwen").unwrap();
        assert!(d.begin("qwen").unwrap_err().contains("already downloading"));
        let other = d.begin("gemma").unwrap();
        drop(first);
        let again = d.begin("qwen").unwrap();
        drop((other, again));
    }
}
