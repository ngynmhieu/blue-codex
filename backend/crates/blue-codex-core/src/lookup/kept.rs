//! The model's answers from before, in `lookups.json` in the game's folder, so
//! the same text shows at once the next time.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

const FILE: &str = "lookups.json";

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Entry {
    en: String,
    vi: String,
    /// The model that answered, and the game's words it was told. With others
    /// the answer could be better now.
    model: String,
    told: String,
}

#[derive(Default, Serialize, Deserialize)]
struct Saved {
    answers: Vec<Entry>,
}

pub struct Kept {
    file: Option<PathBuf>,
    saved: Saved,
    changed: bool,
}

impl Kept {
    /// A missing or damaged file is empty: it only costs asking again. With no
    /// folder nothing is saved, nor when the file cannot be read just now, so the
    /// answers in it are not replaced.
    pub fn load(dir: Option<&Path>) -> Kept {
        let file = dir.map(|dir| dir.join(FILE));
        let (file, text) = match file.as_ref().map(std::fs::read) {
            Some(Err(e)) if e.kind() != std::io::ErrorKind::NotFound => (None, vec![]),
            read => (file, read.and_then(Result::ok).unwrap_or_default()),
        };
        let saved = serde_json::from_slice(&text).unwrap_or_default();
        Kept { file, saved, changed: false }
    }

    pub fn find(&self, en: &str, model: &str, told: &str) -> Option<&str> {
        let en = key(en);
        self.saved.answers.iter().find(|a| key(&a.en) == en && a.model == model && a.told == told).map(|a| a.vi.as_str())
    }

    /// One answer for each English text: it takes the old one's place.
    pub fn add(&mut self, en: &str, vi: &str, model: &str, told: &str) {
        let same = key(en);
        self.saved.answers.retain(|a| key(&a.en) != same);
        self.saved.answers.push(Entry { en: en.into(), vi: vi.into(), model: model.into(), told: told.into() });
        self.changed = true;
    }

    /// Writes nothing when nothing was added.
    pub fn save(&mut self) -> Result<(), String> {
        let Some(file) = self.file.as_ref().filter(|_| self.changed) else { return Ok(()) };
        let failed = |e: std::io::Error| format!("Could not keep the answers: {e}");
        let temp = file.with_extension("json.tmp");
        let text = serde_json::to_string_pretty(&self.saved).map_err(|e| e.to_string())?;
        std::fs::write(&temp, text).and_then(|()| std::fs::rename(&temp, file)).map_err(failed)?;
        self.changed = false;
        Ok(())
    }
}

/// The same text in other capitals or spaces is the same text.
fn key(en: &str) -> String {
    en.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_answer_is_found_again_after_loading() {
        let tmp = tempfile::tempdir().unwrap();
        let mut kept = Kept::load(Some(tmp.path()));
        kept.add("Heals by 20%", "Hồi 20%", "small", "");
        kept.save().unwrap();
        let kept = Kept::load(Some(tmp.path()));
        assert_eq!(kept.find("HEALS  by 20%", "small", ""), Some("Hồi 20%"));
        assert_eq!(kept.find("Heals by 30%", "small", ""), None);
        assert_eq!(kept.find("Heals by 20%", "large", ""), None);
        assert_eq!(kept.find("Heals by 20%", "small", "Heal = Hồi"), None);
        assert_eq!(std::fs::read_dir(tmp.path()).unwrap().count(), 1, "no temp file is left");
    }

    #[test]
    fn a_newer_answer_takes_the_place_of_the_old_one() {
        let mut kept = Kept::load(None);
        kept.add("Heal", "Chữa", "small", "");
        kept.add("heal", "Hồi máu", "small", "Heal = Hồi");
        assert_eq!(kept.saved.answers.len(), 1);
        assert_eq!(kept.find("Heal", "small", "Heal = Hồi"), Some("Hồi máu"));
        assert!(kept.save().is_ok());
    }

    #[test]
    fn a_file_that_cannot_be_read_is_left_alone() {
        let tmp = tempfile::tempdir().unwrap();
        // A folder in its place cannot be read as a file.
        std::fs::create_dir(tmp.path().join(FILE)).unwrap();
        let mut kept = Kept::load(Some(tmp.path()));
        kept.add("Heal", "Chữa", "small", "");
        assert!(kept.save().is_ok());
        assert_eq!(std::fs::read_dir(tmp.path()).unwrap().count(), 1);
    }

    #[test]
    fn a_damaged_file_is_empty_and_replaced() {
        let tmp = tempfile::tempdir().unwrap();
        std::fs::write(tmp.path().join(FILE), "{oops").unwrap();
        let mut kept = Kept::load(Some(tmp.path()));
        kept.save().unwrap();
        assert_eq!(std::fs::read_to_string(tmp.path().join(FILE)).unwrap(), "{oops", "nothing new, nothing written");
        kept.add("Heal", "Chữa", "small", "");
        kept.save().unwrap();
        assert!(Kept::load(Some(tmp.path())).find("Heal", "small", "").is_some());
    }
}
