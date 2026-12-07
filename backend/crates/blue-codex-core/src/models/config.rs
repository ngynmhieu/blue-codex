use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Builder,
    Translator,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ModelConfig {
    pub id: String,
    pub name: String,
    pub roles: Vec<Role>,
    #[serde(default)]
    pub hf_repo: Option<String>,
    #[serde(default)]
    pub gguf_file: Option<String>,
    pub n_ctx: u32,
    pub n_gpu_layers: i32,
    #[serde(default)]
    pub extra_args: Vec<String>,
    /// `--jinja` (the GGUF's own Jinja template) or `--no-jinja`. Off for a
    /// model that names one of llama.cpp's built-in templates with
    /// `--chat-template`: with Jinja on (llama-server's default), that name is
    /// compiled as the template text itself.
    #[serde(default = "default_true")]
    pub jinja: bool,
    #[serde(default)]
    pub endpoint_url: Option<String>,
    #[serde(default)]
    pub request_extra: Option<serde_json::Value>,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, thiserror::Error)]
pub enum ConfigError {
    #[error("cannot read {}: {source}", path.display())]
    Io { path: PathBuf, source: std::io::Error },
    #[error("invalid model config {}: {source}", path.display())]
    Parse { path: PathBuf, source: serde_json::Error },
    #[error("duplicate model id: {0}")]
    DuplicateId(String),
}

/// Loads every `*.json` model config in `dir`, sorted by id.
pub fn load_configs(dir: &Path) -> Result<Vec<ModelConfig>, ConfigError> {
    let io = |path: &Path| {
        let path = path.to_path_buf();
        move |source| ConfigError::Io { path, source }
    };
    let mut cfgs: Vec<ModelConfig> = Vec::new();
    for entry in std::fs::read_dir(dir).map_err(io(dir))? {
        let path = entry.map_err(io(dir))?.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let text = std::fs::read_to_string(&path).map_err(io(&path))?;
        let cfg: ModelConfig = serde_json::from_str(&text)
            .map_err(|source| ConfigError::Parse { path: path.clone(), source })?;
        if cfgs.iter().any(|c| c.id == cfg.id) {
            return Err(ConfigError::DuplicateId(cfg.id));
        }
        cfgs.push(cfg);
    }
    cfgs.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(cfgs)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn write(dir: &std::path::Path, file: &str, id: &str) {
        let body = format!(
            r#"{{"id":"{id}","name":"N {id}","roles":["translator"],"n_ctx":8192,"n_gpu_layers":-1}}"#
        );
        fs::write(dir.join(file), body).unwrap();
    }

    #[test]
    fn load_configs_reads_all_and_rejects_duplicate_ids() {
        let tmp = tempfile::tempdir().unwrap();
        write(tmp.path(), "b.json", "b-model");
        write(tmp.path(), "a.json", "a-model");
        let cfgs = load_configs(tmp.path()).unwrap();
        let ids: Vec<_> = cfgs.iter().map(|c| c.id.as_str()).collect();
        assert_eq!(ids, ["a-model", "b-model"]);
        assert_eq!(cfgs[0].roles, vec![Role::Translator]);
        assert!(cfgs[0].extra_args.is_empty());
        assert!(cfgs[0].jinja, "jinja defaults to on");

        write(tmp.path(), "c.json", "a-model");
        assert!(matches!(
            load_configs(tmp.path()),
            Err(ConfigError::DuplicateId(id)) if id == "a-model"
        ));
    }

    #[test]
    fn bundled_configs_parse() {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../models");
        let cfgs = load_configs(&dir).unwrap();
        let ids: Vec<_> = cfgs.iter().map(|c| c.id.as_str()).collect();
        assert_eq!(ids, ["hy-mt3-7b", "qwen3.8-27b", "translategemma-12b"]);
        let q = cfgs.iter().find(|c| c.id == "qwen3.8-27b").unwrap();
        assert_eq!(q.roles, vec![Role::Builder, Role::Translator]);
        assert!(q.request_extra.is_some());
        assert!(q.jinja);
        let g = cfgs.iter().find(|c| c.id == "translategemma-12b").unwrap();
        assert!(!g.jinja, "TranslateGemma uses llama.cpp's built-in gemma template");
        assert_eq!(g.extra_args, ["--chat-template", "gemma"]);
    }
}
