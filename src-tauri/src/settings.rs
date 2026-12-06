use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub model_files: HashMap<String, PathBuf>,
    pub model_endpoints: HashMap<String, String>,
    pub translator_model: Option<String>,
}

impl Settings {
    /// Missing or corrupt file yields defaults.
    pub fn load(path: &Path) -> Settings {
        std::fs::read_to_string(path)
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_default()
    }

    pub fn save(&self, path: &Path) -> std::io::Result<()> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let json = serde_json::to_string_pretty(self).map_err(std::io::Error::other)?;
        std::fs::write(path, json)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_roundtrip_and_corrupt_file_gives_default() {
        let tmp = tempfile::tempdir().unwrap();
        let p = tmp.path().join("Cài đặt").join("settings.json");
        assert_eq!(Settings::load(&p), Settings::default());

        let mut s = Settings::default();
        s.model_files.insert("m".into(), "C:/a b/Mô hình/x.gguf".into());
        s.model_endpoints.insert("e".into(), "http://x".into());
        s.translator_model = Some("m".into());
        s.save(&p).unwrap();
        assert_eq!(Settings::load(&p), s);

        std::fs::write(&p, "{ not json").unwrap();
        assert_eq!(Settings::load(&p), Settings::default());
    }
}
