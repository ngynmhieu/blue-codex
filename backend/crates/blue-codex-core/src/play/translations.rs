//! The Vietnamese for each script sentence (`translations/sentences.jsonl` in
//! the game folder) and the subtitle for a search answer (ADR-0027).

use super::find::{Answer, Match};
use super::key::key;
use super::script::{Script, rows};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;

/// About two subtitle rows at the largest size.
const LONG_VI: usize = 180;

/// The hero's name in the script, and the one the player gave them.
pub struct HeroName {
    pub script: String,
    pub yours: String,
}

impl HeroName {
    /// Puts the player's name in place of the script's, whole words only.
    pub fn apply(&self, text: &str) -> String {
        if self.script.is_empty() || self.yours.trim().is_empty() {
            return text.to_string();
        }
        let mut out = String::with_capacity(text.len());
        let mut rest = text;
        while let Some(at) = rest.find(&self.script) {
            let after = &rest[at + self.script.len()..];
            out.push_str(&rest[..at]);
            let inside_word = out.ends_with(char::is_alphanumeric) || after.starts_with(char::is_alphanumeric);
            out.push_str(if inside_word { &self.script } else { self.yours.trim() });
            rest = after;
        }
        out + rest
    }
}

#[derive(Deserialize)]
struct Entry {
    id: String,
    /// The English it translates, to catch a file that has shifted.
    en: String,
    vi: String,
}

/// Vietnamese by sentence id, and the speakers' titles.
#[derive(Debug)]
pub struct Translations {
    vi: HashMap<String, String>,
    /// By the script's name without its number: "Head Cook" → "Bếp trưởng".
    speakers: HashMap<String, String>,
}

/// What loading found. It holds ids only, so it is safe to show or log.
#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize)]
pub struct LoadReport {
    pub translated: usize,
    /// Script sentences with no Vietnamese.
    pub missing: usize,
    /// Entries left out: unknown or repeated id, no Vietnamese, or English
    /// that is not the script's.
    pub refused: Vec<String>,
    /// Loaded, but likely longer than two subtitle rows.
    pub too_long: Vec<String>,
}

impl Translations {
    pub fn parse(text: &str, script: &Script) -> Result<(Translations, LoadReport), String> {
        let sentences = || script.lines.iter().flat_map(|l| &l.sentences);
        let english: HashMap<&str, String> = sentences().map(|s| (s.id.as_str(), key(&s.en))).collect();
        let mut vi = HashMap::new();
        let mut report = LoadReport::default();
        for (row, json) in rows(text) {
            let e: Entry = serde_json::from_str(json)
                .map_err(|e| format!("The translations are damaged at line {row}, column {}.", e.column()))?;
            let fits = english.get(e.id.as_str()).is_some_and(|en| *en == key(&e.en));
            let text = e.vi.trim();
            if !fits || text.is_empty() || vi.contains_key(&e.id) {
                report.refused.push(e.id);
                continue;
            }
            if text.chars().count() > LONG_VI {
                report.too_long.push(e.id.clone());
            }
            vi.insert(e.id, text.to_string());
        }
        report.translated = vi.len();
        report.missing = english.len() - vi.len();
        Ok((Translations { vi, speakers: HashMap::new() }, report))
    }

    /// Takes the names from the text of `speakers.json`: `{"Head Cook": "Bếp trưởng"}`.
    pub fn with_speakers(mut self, text: &str) -> Result<Translations, String> {
        self.speakers = serde_json::from_str(text.trim_start_matches('\u{feff}'))
            .map_err(|e| format!("The speakers' names are damaged at line {}, column {}.", e.line(), e.column()))?;
        self.speakers.retain(|_, vi| !vi.trim().is_empty());
        Ok(self)
    }

    /// The speaker as the subtitle names them: without the script's number, and in
    /// Vietnamese if the game's text has it. Personal names have none and stay.
    pub fn speaker<'a>(&'a self, name: &'a str) -> &'a str {
        let name = name.split('(').next().unwrap_or_default().trim();
        self.speakers.get(name).map_or(name, |vi| vi.trim())
    }

    /// A game with no translations yet is not an error: all are missing.
    /// Without a file for the speakers their names stay as the script has them.
    pub fn load(game_dir: &Path, script: &Script) -> Result<(Translations, LoadReport), String> {
        let read = |file: &str| {
            let path = game_dir.join("translations").join(file);
            match std::fs::read_to_string(&path) {
                Ok(text) => Ok(Some(text)),
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
                Err(e) => Err(format!("Cannot read {}: {e}", path.display())),
            }
        };
        let (translations, report) = Translations::parse(&read("sentences.jsonl")?.unwrap_or_default(), script)?;
        match read("speakers.json")? {
            Some(names) => Ok((translations.with_speakers(&names)?, report)),
            None => Ok((translations, report)),
        }
    }
}

/// What to put on screen for one bubble.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Subtitle {
    Show { speaker: String, vi: String },
    /// Found, but these sentences have no Vietnamese yet.
    NotTranslated { ids: Vec<String> },
    /// Several places fit and their Vietnamese differs.
    Unsure { ids: Vec<String> },
    NotFound,
}

pub fn subtitle(script: &Script, translations: &Translations, answer: &Answer, hero: Option<&HeroName>) -> Subtitle {
    let candidates = match answer {
        Answer::NotFound => return Subtitle::NotFound,
        Answer::Found(m) => return one(script, translations, m, hero),
        Answer::Unsure(candidates) => candidates,
    };
    let mut subtitles = candidates.iter().map(|m| one(script, translations, m, hero));
    if let Some(first @ Subtitle::Show { .. }) = subtitles.next()
        && subtitles.all(|s| s == first)
    {
        return first;
    }
    Subtitle::Unsure { ids: candidates.iter().flat_map(|m| ids(script, m)).collect() }
}

fn ids(script: &Script, m: &Match) -> Vec<String> {
    script.lines[m.line].sentences[m.sentences.clone()].iter().map(|s| s.id.clone()).collect()
}

fn one(script: &Script, translations: &Translations, m: &Match, hero: Option<&HeroName>) -> Subtitle {
    let ids = ids(script, m);
    let (found, missing): (Vec<_>, Vec<_>) = ids.into_iter().partition(|id| translations.vi.contains_key(id));
    if !missing.is_empty() {
        return Subtitle::NotTranslated { ids: missing };
    }
    let vi = found.iter().map(|id| translations.vi[id].as_str()).collect::<Vec<_>>().join(" ");
    let line = &script.lines[m.line];
    let name = if line.plain { "" } else { translations.speaker(&line.speaker) };
    let yours = |text: &str| hero.map_or_else(|| text.to_string(), |h| h.apply(text));
    Subtitle::Show { speaker: yours(name), vi: yours(&vi) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::play::script::tests::script_of;
    use crate::play::{Bubble, Finder};

    fn script() -> Script {
        script_of(&[
            ("Guard (1)", &["Halt!", "Who goes there?", "Speak, or I shall ring the bell."]),
            ("Cook", &["The soup is ready."]),
            ("Cook", &["What?"]),
            ("Cook", &["What?"]),
        ])
    }

    fn row(id: &str, en: &str, vi: &str) -> String {
        serde_json::json!({ "id": id, "en": en, "vi": vi }).to_string()
    }

    fn load(rows: &[String]) -> (Translations, LoadReport) {
        Translations::parse(&rows.join("\n"), &script()).unwrap()
    }

    fn show(tr: &Translations, text: &str) -> Subtitle {
        let s = script();
        subtitle(&s, tr, &Finder::new(&s).find(&Bubble { text, speaker: None, last_line: None }), None)
    }

    fn shown(speaker: &str, vi: &str) -> Subtitle {
        Subtitle::Show { speaker: speaker.into(), vi: vi.into() }
    }

    #[test]
    fn joins_sentences() {
        let (tr, report) = load(&[row("l0.0", "Halt!", "Đứng lại!"), row("l0.1", "Who goes there?", "Ai đó?")]);
        assert_eq!(show(&tr, "Halt! Who goes there?"), shown("Guard", "Đứng lại! Ai đó?"));
        assert_eq!((report.translated, report.missing), (2, 4));
    }

    #[test]
    fn a_title_is_shown_in_vietnamese() {
        let (tr, _) = load(&[row("l0.0", "Halt!", "Đứng lại!"), row("l1.0", "The soup is ready.", "Súp xong rồi.")]);
        let tr = tr.with_speakers(r#"{"Guard": "Lính gác", "Cook": " "}"#).unwrap();
        assert_eq!(show(&tr, "Halt!"), shown("Lính gác", "Đứng lại!"));
        assert_eq!(show(&tr, "The soup is ready."), shown("Cook", "Súp xong rồi."));
    }

    #[test]
    fn a_damaged_list_of_speakers_is_an_error() {
        let e = load(&[]).0.with_speakers("{\"Guard\": ").err().unwrap();
        assert!(e.contains("line 1") && !e.contains("Guard"), "{e}");
    }

    #[test]
    fn reports_missing_sentence() {
        let (tr, _) = load(&[row("l0.0", "Halt!", "Đứng lại!")]);
        assert_eq!(show(&tr, "Halt! Who goes there?"), Subtitle::NotTranslated { ids: vec!["l0.1".into()] });
        assert_eq!(show(&tr, "Nothing like it in here."), Subtitle::NotFound);
    }

    #[test]
    fn refuses_wrong_english() {
        let (tr, report) = load(&[row("l0.1", "Speak, or I shall ring the bell.", "Nói đi!")]);
        assert_eq!(report.refused, ["l0.1"]);
        assert_eq!(show(&tr, "Who goes there?"), Subtitle::NotTranslated { ids: vec!["l0.1".into()] });
    }

    #[test]
    fn refuses_unknown_id_blank_and_repeated() {
        let (tr, report) = load(&[
            row("l9.0", "Halt!", "Đứng lại!"),
            row("l1.0", "The soup is ready.", "  "),
            row("l0.0", "Halt!", "Đứng lại!"),
            row("l0.0", "Halt!", "Dừng lại!"),
        ]);
        assert_eq!(report.refused, ["l9.0", "l1.0", "l0.0"]);
        assert_eq!((report.translated, report.missing), (1, 5));
        assert_eq!(show(&tr, "Halt!"), shown("Guard", "Đứng lại!"));
    }

    #[test]
    fn lists_long_ones_but_keeps_them() {
        let (_, report) = load(&[row("l0.0", "Halt!", &"ấ".repeat(181)), row("l1.0", "The soup is ready.", &"ấ".repeat(180))]);
        assert_eq!(report.too_long, ["l0.0"]);
        assert_eq!(report.translated, 2);
    }

    #[test]
    fn same_vietnamese_settles_unsure() {
        let (tr, _) = load(&[row("l2.0", "What?", "Cái gì?"), row("l3.0", "What?", "Cái gì?")]);
        assert_eq!(show(&tr, "What?"), shown("Cook", "Cái gì?"));
    }

    #[test]
    fn different_vietnamese_stays_unsure() {
        let unsure = Subtitle::Unsure { ids: vec!["l2.0".into(), "l3.0".into()] };
        let (tr, _) = load(&[row("l2.0", "What?", "Cái gì?"), row("l3.0", "What?", "Sao?")]);
        assert_eq!(show(&tr, "What?"), unsure);
        let (tr, _) = load(&[row("l2.0", "What?", "Cái gì?")]);
        assert_eq!(show(&tr, "What?"), unsure);
    }

    #[test]
    fn no_file_means_all_missing() {
        let tmp = tempfile::tempdir().unwrap();
        let (_, report) = Translations::load(tmp.path(), &script()).unwrap();
        assert_eq!(report, LoadReport { missing: 6, ..Default::default() });
    }

    #[test]
    fn accepts_bom_and_crlf() {
        let text = format!("\u{feff}{}\r\n{}\r\n\r\n", row("l0.0", "Halt!", "Đứng lại!"), row("l0.1", "Who goes there?", "Ai đó?"));
        assert_eq!(Translations::parse(&text, &script()).unwrap().1.translated, 2);
    }

    #[test]
    fn damaged_rows_are_named_not_quoted() {
        let e = Translations::parse("{\"id\":\"l0.0\",\"en\":\"Halt!\"", &script()).err().unwrap();
        assert!(e.contains("line 1") && !e.contains("Halt"), "{e}");
    }

    #[test]
    fn a_renamed_hero_is_found_and_shown() {
        let s = script_of(&[("Arlen", &["Will Arlen come?"]), ("Cook", &["Arlenford will fall."])]);
        let text = [row("l0.0", "Will Arlen come?", "Arlen sẽ đến chứ?"), row("l1.0", "Arlenford will fall.", "Arlenford sẽ thất thủ.")].join("\n");
        let (tr, _) = Translations::parse(&text, &s).unwrap();
        let hero = HeroName { script: "Arlen".into(), yours: "Will".into() };
        let finder = Finder::with_hero(&s, Some(&hero));
        let show = |text| subtitle(&s, &tr, &finder.find(&Bubble { text, speaker: Some("Will"), last_line: None }), Some(&hero));
        assert_eq!(show("Will Will come?"), shown("Will", "Will sẽ đến chứ?"));
        assert_eq!(show("Arlenford will fall."), shown("Cook", "Arlenford sẽ thất thủ."));
    }

    #[test]
    fn a_blank_hero_name_changes_nothing() {
        let hero = HeroName { script: "Arlen".into(), yours: " ".into() };
        assert_eq!(hero.apply("Arlen waits."), "Arlen waits.");
        let hero = HeroName { script: "".into(), yours: "Will".into() };
        assert_eq!(hero.apply("Arlen waits."), "Arlen waits.");
    }
}
