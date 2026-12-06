use crate::modules::models::config::ModelConfig;
use crate::modules::settings::Settings;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ModelLocation {
    File(PathBuf),
    Endpoint(String),
    Missing,
}

#[derive(Debug, Clone)]
pub struct SearchPaths {
    pub app_models_dir: PathBuf,
    pub hf_cache_dirs: Vec<PathBuf>,
}

impl SearchPaths {
    /// Hugging Face hub caches, in priority order, keeping only existing dirs:
    /// `HF_HUB_CACHE`, `HF_HOME\hub`, `%USERPROFILE%\.cache\huggingface\hub`.
    pub fn from_env(app_models_dir: PathBuf) -> Self {
        let var = |k: &str| std::env::var_os(k).filter(|v| !v.is_empty()).map(PathBuf::from);
        let candidates = [
            var("HF_HUB_CACHE"),
            var("HF_HOME").map(|p| p.join("hub")),
            var("USERPROFILE").map(|p| p.join(".cache").join("huggingface").join("hub")),
        ];
        let hf_cache_dirs = candidates.into_iter().flatten().filter(|p| p.is_dir()).collect();
        Self { app_models_dir, hf_cache_dirs }
    }
}

fn find_in_hf_cache(cache: &Path, repo: &str, file: &str) -> Option<PathBuf> {
    let snapshots = cache
        .join(format!("models--{}", repo.replace('/', "--")))
        .join("snapshots");
    let mut dirs: Vec<PathBuf> = std::fs::read_dir(snapshots)
        .ok()?
        .filter_map(|e| e.ok().map(|e| e.path()))
        .collect();
    dirs.sort();
    dirs.into_iter().map(|d| d.join(file)).find(|p| p.is_file())
}

/// The server's base address: trimmed, without trailing `/` or `/v1` (the
/// client adds `/v1/...` itself). `None` when nothing is left.
pub fn normalize_endpoint(url: &str) -> Option<String> {
    let url = url.trim().trim_end_matches('/');
    let url = url.strip_suffix("/v1").unwrap_or(url).trim_end_matches('/');
    (!url.is_empty()).then(|| url.to_string())
}

/// Order: settings endpoint, settings file (if it exists), config endpoint,
/// `app_models_dir/<gguf_file>`, HF cache, else `Missing`.
pub fn resolve(cfg: &ModelConfig, settings: &Settings, paths: &SearchPaths) -> ModelLocation {
    if let Some(url) = settings.model_endpoints.get(&cfg.id).and_then(|u| normalize_endpoint(u)) {
        return ModelLocation::Endpoint(url);
    }
    if let Some(p) = settings.model_files.get(&cfg.id).filter(|p| p.is_file()) {
        return ModelLocation::File(p.clone());
    }
    if let Some(url) = cfg.endpoint_url.as_deref().and_then(normalize_endpoint) {
        return ModelLocation::Endpoint(url);
    }
    if let Some(file) = &cfg.gguf_file {
        let local = paths.app_models_dir.join(file);
        if local.is_file() {
            return ModelLocation::File(local);
        }
        if let Some(repo) = &cfg.hf_repo {
            for cache in &paths.hf_cache_dirs {
                if let Some(p) = find_in_hf_cache(cache, repo, file) {
                    return ModelLocation::File(p);
                }
            }
        }
    }
    ModelLocation::Missing
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::models::config::{ModelConfig, Role};
    use crate::modules::settings::Settings;
    use std::fs;
    use std::path::Path;

    fn qwen() -> ModelConfig {
        ModelConfig {
            id: "qwen3.8-27b".into(),
            name: "Qwen".into(),
            roles: vec![Role::Builder],
            hf_repo: Some("unsloth/Qwen3.8-27B-GGUF".into()),
            gguf_file: Some("Qwen3.8-27B-UD-Q3_K_XL.gguf".into()),
            n_ctx: 16384,
            n_gpu_layers: -1,
            extra_args: vec![],
            jinja: true,
            endpoint_url: None,
            request_extra: None,
        }
    }

    fn touch(p: &Path) {
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, b"x").unwrap();
    }

    #[test]
    fn resolve_prefers_settings_endpoint_then_file_then_config_endpoint() {
        let tmp = tempfile::tempdir().unwrap();
        let app = tmp.path().join("Mô hình");
        let paths = SearchPaths { app_models_dir: app.clone(), hf_cache_dirs: vec![] };
        let mut cfg = qwen();
        let mut s = Settings::default();

        assert_eq!(resolve(&cfg, &s, &paths), ModelLocation::Missing);

        touch(&app.join("Qwen3.8-27B-UD-Q3_K_XL.gguf"));
        assert_eq!(
            resolve(&cfg, &s, &paths),
            ModelLocation::File(app.join("Qwen3.8-27B-UD-Q3_K_XL.gguf"))
        );

        cfg.endpoint_url = Some("http://cfg".into());
        assert_eq!(resolve(&cfg, &s, &paths), ModelLocation::Endpoint("http://cfg".into()));

        let custom = tmp.path().join("my dir").join("custom.gguf");
        touch(&custom);
        s.model_files.insert(cfg.id.clone(), custom.clone());
        assert_eq!(resolve(&cfg, &s, &paths), ModelLocation::File(custom));

        s.model_endpoints.insert(cfg.id.clone(), "http://set".into());
        assert_eq!(resolve(&cfg, &s, &paths), ModelLocation::Endpoint("http://set".into()));
    }

    #[test]
    fn endpoint_urls_are_normalised() {
        assert_eq!(normalize_endpoint("  http://192.168.1.5:8080/v1/ \n"), Some("http://192.168.1.5:8080".into()));
        assert_eq!(normalize_endpoint("http://host:8080/"), Some("http://host:8080".into()));
        assert_eq!(normalize_endpoint("http://host:8080/v1"), Some("http://host:8080".into()));
        assert_eq!(normalize_endpoint("https://host/api"), Some("https://host/api".into()));
        assert_eq!(normalize_endpoint("   "), None);
        assert_eq!(normalize_endpoint("/"), None);

        let mut s = Settings::default();
        s.model_endpoints.insert("qwen3.8-27b".into(), "http://set/v1/".into());
        let paths = SearchPaths { app_models_dir: "none".into(), hf_cache_dirs: vec![] };
        assert_eq!(resolve(&qwen(), &s, &paths), ModelLocation::Endpoint("http://set".into()));
        let cfg = ModelConfig { endpoint_url: Some("http://cfg/".into()), ..qwen() };
        assert_eq!(resolve(&cfg, &Settings::default(), &paths), ModelLocation::Endpoint("http://cfg".into()));
    }

    #[test]
    fn resolve_finds_file_in_hf_cache_snapshot() {
        let tmp = tempfile::tempdir().unwrap();
        let cache = tmp.path().join("hub");
        let f = cache
            .join("models--unsloth--Qwen3.8-27B-GGUF/snapshots/abc123/Qwen3.8-27B-UD-Q3_K_XL.gguf");
        touch(&f);
        let paths = SearchPaths {
            app_models_dir: tmp.path().join("none"),
            hf_cache_dirs: vec![cache],
        };
        assert_eq!(resolve(&qwen(), &Settings::default(), &paths), ModelLocation::File(f));
    }

    #[test]
    fn resolve_ignores_settings_file_that_no_longer_exists() {
        let tmp = tempfile::tempdir().unwrap();
        let mut cfg = qwen();
        cfg.endpoint_url = Some("http://cfg".into());
        let mut s = Settings::default();
        s.model_files.insert(cfg.id.clone(), tmp.path().join("gone.gguf"));
        let paths = SearchPaths { app_models_dir: tmp.path().to_path_buf(), hf_cache_dirs: vec![] };
        assert_eq!(resolve(&cfg, &s, &paths), ModelLocation::Endpoint("http://cfg".into()));
    }

    #[test]
    #[ignore]
    fn print_resolution() {
        let paths = SearchPaths::from_env(std::env::temp_dir().join("blue-codex-none"));
        println!("hf_cache_dirs = {:?}", paths.hf_cache_dirs);
        println!("{:?}", resolve(&qwen(), &Settings::default(), &paths));
    }
}
