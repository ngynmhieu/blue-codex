//! The test lines: one JSON object per line (`fft-30.jsonl`), each with the
//! context the translator gets.

use crate::modules::llm::TranslationContext;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LineKind {
    /// thou/thy/art, inverted syntax.
    Archaic,
    /// How characters address each other.
    Address,
    /// Factions, places, holy objects.
    Term,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EvalLine {
    pub id: String,
    pub scene: String,
    pub speaker: String,
    pub listener: Option<String>,
    pub en: String,
    pub kind: LineKind,
    pub context: TranslationContext,
}

#[derive(Debug, thiserror::Error)]
pub enum FixtureError {
    #[error("cannot read {}: {source}", path.display())]
    Io { path: PathBuf, source: std::io::Error },
    #[error("{}, line {line}: {source}", path.display())]
    Parse { path: PathBuf, line: usize, source: serde_json::Error },
    #[error("duplicate line id: {0}")]
    DuplicateId(String),
    #[error("line {0} has no English text")]
    EmptyText(String),
}

/// Reads the fixture; blank lines are skipped.
pub fn load_fixture(path: &Path) -> Result<Vec<EvalLine>, FixtureError> {
    let text = std::fs::read_to_string(path)
        .map_err(|source| FixtureError::Io { path: path.to_path_buf(), source })?;
    let mut seen = HashSet::new();
    let mut lines = Vec::new();
    for (i, raw) in text.lines().enumerate() {
        if raw.trim().is_empty() {
            continue;
        }
        let line: EvalLine = serde_json::from_str(raw)
            .map_err(|source| FixtureError::Parse { path: path.to_path_buf(), line: i + 1, source })?;
        if line.en.trim().is_empty() {
            return Err(FixtureError::EmptyText(line.id));
        }
        if !seen.insert(line.id.clone()) {
            return Err(FixtureError::DuplicateId(line.id));
        }
        lines.push(line);
    }
    Ok(lines)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn json(id: &str, en: &str) -> String {
        serde_json::json!({
            "id": id,
            "scene": "c1-eagrose",
            "speaker": "Ramza",
            "listener": "Zalbaag",
            "en": en,
            "kind": "address",
            "context": {
                "game_card": "A war story.",
                "characters": [{ "name": "Ramza", "description": "Youngest son.", "addresses": [] }],
                "terms": [],
                "story_so_far": "",
                "scene_summary": "A homecoming.",
                "examples": []
            }
        })
        .to_string()
    }

    #[test]
    fn fixture_loads_and_rejects_duplicates_and_empty_text() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("Bộ thử.jsonl");

        std::fs::write(&path, format!("{}\n\n{}\n", json("l1", "Thank you."), json("l2", "Lord Brother!"))).unwrap();
        let lines = load_fixture(&path).unwrap();
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0].id, "l1");
        assert_eq!(lines[0].kind, LineKind::Address);
        assert_eq!(lines[0].listener.as_deref(), Some("Zalbaag"));
        assert_eq!(lines[1].context.scene_summary, "A homecoming.");

        std::fs::write(&path, format!("{}\n{}\n", json("l1", "a"), json("l1", "b"))).unwrap();
        assert!(matches!(load_fixture(&path), Err(FixtureError::DuplicateId(id)) if id == "l1"));

        std::fs::write(&path, format!("{}\n", json("l3", "  "))).unwrap();
        assert!(matches!(load_fixture(&path), Err(FixtureError::EmptyText(id)) if id == "l3"));

        std::fs::write(&path, "{ not json\n").unwrap();
        assert!(matches!(load_fixture(&path), Err(FixtureError::Parse { line: 1, .. })));
    }

    /// Checks the hand-made fixture in the app data folder
    /// (`%APPDATA%\dev.hieu.bluecodex\eval`, never in git):
    /// `cargo test --manifest-path backend/Cargo.toml real_fixture_is_well_formed -- --ignored`
    #[test]
    #[ignore]
    fn real_fixture_is_well_formed() {
        let app_data = PathBuf::from(std::env::var_os("APPDATA").expect("APPDATA")).join("dev.hieu.bluecodex");
        let path = crate::modules::eval::eval_dir(&app_data).join("fft-30.jsonl");
        let lines = load_fixture(&path).unwrap();
        assert_eq!(lines.len(), 30);
        for kind in [LineKind::Archaic, LineKind::Address, LineKind::Term] {
            assert_eq!(lines.iter().filter(|l| l.kind == kind).count(), 10, "{kind:?}");
        }
        for l in &lines {
            assert!(!l.context.scene_summary.is_empty(), "{}", l.id);
            assert!(l.context.characters.iter().any(|c| c.name == l.speaker), "{}", l.id);
            if let Some(listener) = &l.listener {
                assert!(l.context.characters.iter().any(|c| c.name == *listener), "{}", l.id);
            }
            assert!(l.context.characters.iter().all(|c| c.addresses.is_empty()), "{}: no pronouns given", l.id);
        }
    }
}
