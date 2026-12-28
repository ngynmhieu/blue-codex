//! The game's script, sentence by sentence: `script/lines.jsonl` in the game
//! folder, written once by `tools/script/split_script.py` (ADR-0027).

use serde::Deserialize;
use std::collections::HashSet;
use std::path::Path;

/// One sentence. Its id never changes; translations point at it.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Sentence {
    pub id: String,
    pub en: String,
}

/// One line of the script: what a speaker says in one go. The game may spread
/// it over several bubbles.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Line {
    pub id: String,
    pub speaker: String,
    #[serde(default)]
    pub scene: String,
    /// Shown on the scene itself, without a speech bubble or a name: narration, a
    /// title, the name of a place.
    #[serde(default)]
    pub plain: bool,
    pub sentences: Vec<Sentence>,
}

/// Every line, in script order.
#[derive(Debug, Clone)]
pub struct Script {
    pub lines: Vec<Line>,
}

impl Script {
    /// Errors name a row or an id, never the text: it may be a story spoiler.
    pub fn parse(text: &str) -> Result<Script, String> {
        let mut lines = Vec::new();
        let mut ids = HashSet::new();
        for (row, json) in rows(text) {
            let line: Line = serde_json::from_str(json)
                .map_err(|e| format!("The script is damaged at line {row}, column {}.", e.column()))?;
            if line.sentences.is_empty() {
                return Err(format!("The script line {} has no sentences.", line.id));
            }
            for id in std::iter::once(&line.id).chain(line.sentences.iter().map(|s| &s.id)) {
                if !ids.insert(id.clone()) {
                    return Err(format!("The script uses the id {id} twice."));
                }
            }
            lines.push(line);
        }
        Ok(Script { lines })
    }

    pub fn load(game_dir: &Path) -> Result<Script, String> {
        let path = game_dir.join("script").join("lines.jsonl");
        match std::fs::read_to_string(&path) {
            Ok(text) => Script::parse(&text),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                Err(format!("This game has no script yet. Put it at {}", path.display()))
            }
            Err(e) => Err(format!("Cannot read {}: {e}", path.display())),
        }
    }
}

/// The filled rows of a JSON-lines file with their row numbers. Files saved by
/// Windows tools may start with a byte-order mark and end rows with CRLF.
pub(super) fn rows(text: &str) -> impl Iterator<Item = (usize, &str)> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    text.lines().enumerate().map(|(i, l)| (i + 1, l.trim())).filter(|(_, l)| !l.is_empty())
}

#[cfg(test)]
pub(super) mod tests {
    use super::*;

    /// A script of `(speaker, sentences)` lines, with ids `l0.0`, `l0.1`, ...
    pub fn script_of(lines: &[(&str, &[&str])]) -> Script {
        let line = |(i, (speaker, sentences)): (usize, &(&str, &[&str]))| Line {
            id: format!("l{i}"),
            speaker: speaker.to_string(),
            scene: String::new(),
            plain: false,
            sentences: sentences.iter().enumerate().map(|(n, en)| Sentence { id: format!("l{i}.{n}"), en: en.to_string() }).collect(),
        };
        Script { lines: lines.iter().enumerate().map(line).collect() }
    }

    const TWO: &str = r#"{"id":"l0001","speaker":"Guard (1)","scene":"The Gate","sentences":[{"id":"l0001.1","en":"Halt!"},{"id":"l0001.2","en":"Who goes there?"}]}
{"id":"l0002","speaker":"Cook","sentences":[{"id":"l0002.1","en":"Soup is ready."}]}
"#;

    #[test]
    fn reads_lines_in_order() {
        let s = Script::parse(TWO).unwrap();
        assert_eq!(s.lines.iter().map(|l| l.id.as_str()).collect::<Vec<_>>(), ["l0001", "l0002"]);
        assert_eq!(s.lines[0].speaker, "Guard (1)");
        assert_eq!(s.lines[0].sentences.len(), 2);
        assert_eq!(s.lines[1].scene, "");
    }

    #[test]
    fn accepts_bom_crlf_and_blank_lines() {
        let messy = format!("\u{feff}{}\r\n\r\n", TWO.replace('\n', "\r\n"));
        assert_eq!(Script::parse(&messy).unwrap().lines, Script::parse(TWO).unwrap().lines);
    }

    #[test]
    fn errors_name_the_line() {
        let broken = TWO.replacen("{\"id\":\"l0002\"", "{oops", 1);
        assert!(Script::parse(&broken).unwrap_err().contains("line 2"));
        let twice = TWO.replace("l0002.1", "l0001.1");
        assert!(Script::parse(&twice).unwrap_err().contains("l0001.1"));
        let empty = r#"{"id":"l0001","speaker":"Cook","sentences":[]}"#;
        assert!(Script::parse(empty).unwrap_err().contains("l0001"));
    }

    #[test]
    fn errors_never_quote_the_script() {
        let broken = r#"{"id":"l0001","speaker":"Cook","sentences":"Soup is ready."}"#;
        assert!(!Script::parse(broken).unwrap_err().contains("Soup"));
    }

    #[test]
    fn loads_from_the_game_folder() {
        let tmp = tempfile::tempdir().unwrap();
        assert!(Script::load(tmp.path()).unwrap_err().starts_with("This game has no script yet"));
        std::fs::create_dir_all(tmp.path().join("script")).unwrap();
        std::fs::write(tmp.path().join("script/lines.jsonl"), TWO).unwrap();
        assert_eq!(Script::load(tmp.path()).unwrap().lines.len(), 2);
    }
}
