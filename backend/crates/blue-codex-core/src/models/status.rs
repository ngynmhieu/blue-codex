//! What the Models screen shows for each model: where it is and whether it is
//! loaded or chosen as the translator.

use super::{resolve, ModelConfig, ModelLocation, Role, SearchPaths};
use crate::settings::Settings;
use serde::Serialize;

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
