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
    /// Missing or corrupt file yields defaults. A corrupt file is moved to
    /// `settings.json.bad` (replacing an older one) so it is not lost on the
    /// next save.
    pub fn load(path: &Path) -> Settings {
        let Ok(text) = std::fs::read_to_string(path) else { return Settings::default() };
        match serde_json::from_str(&text) {
            Ok(settings) => settings,
            Err(e) => {
                let mut bad = path.as_os_str().to_owned();
                bad.push(".bad");
                let bad = PathBuf::from(bad);
                match std::fs::rename(path, &bad) {
                    Ok(()) => eprintln!("blue-codex: {} is not valid ({e}); kept as {}", path.display(), bad.display()),
                    Err(re) => eprintln!("blue-codex: {} is not valid ({e}) and could not be set aside: {re}", path.display()),
                }
                Settings::default()
            }
        }
    }

    /// Atomic: the old file stays whole until the new one is complete.
    pub fn save(&self, path: &Path) -> std::io::Result<()> {
        crate::shared::fs::write_atomic(path, self)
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

    #[test]
    fn corrupt_file_is_kept_as_bad_and_replaces_an_older_bad() {
        let tmp = tempfile::tempdir().unwrap();
        let p = tmp.path().join("settings.json");
        let bad = tmp.path().join("settings.json.bad");
        std::fs::write(&bad, "older bad").unwrap();
        std::fs::write(&p, "{ not json").unwrap();
        assert_eq!(Settings::load(&p), Settings::default());
        assert!(!p.exists(), "the corrupt file is moved aside");
        assert_eq!(std::fs::read_to_string(&bad).unwrap(), "{ not json");
    }

    #[test]
    fn save_goes_through_a_temp_file_and_never_truncates_the_old_one() {
        let tmp = tempfile::tempdir().unwrap();
        let p = tmp.path().join("settings.json");
        let mut s = Settings { translator_model: Some("old".into()), ..Settings::default() };
        s.save(&p).unwrap();
        let names: Vec<_> = std::fs::read_dir(tmp.path()).unwrap().map(|e| e.unwrap().file_name()).collect();
        assert_eq!(names, ["settings.json"], "no temp file left behind");

        // A temp file that cannot be written must leave the old settings whole.
        std::fs::create_dir(tmp.path().join("settings.tmp")).unwrap();
        s.translator_model = Some("new".into());
        assert!(s.save(&p).is_err());
        assert_eq!(Settings::load(&p).translator_model.as_deref(), Some("old"));
    }
}
