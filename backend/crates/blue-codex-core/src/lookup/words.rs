//! The game's own words: names of skills, items, jobs and states with their
//! Vietnamese, from `translations/words.json`, and the terms of the Brief.

use crate::library::Term;
use serde::Deserialize;
use std::path::Path;

pub(crate) const FILE: &str = "translations/words.json";
/// More would confuse the small model and make it slow.
const MOST: usize = 12;

#[derive(Debug, Clone, PartialEq, Deserialize)]
struct Entry {
    en: String,
    vi: String,
}

/// The default has no words.
#[derive(Debug, Default)]
pub struct Words {
    /// Longest first.
    entries: Vec<Entry>,
}

impl Words {
    /// No file, or a damaged one: only the terms.
    pub fn load(dir: &Path, terms: &[Term]) -> Words {
        let filled = |e: &Entry| !e.en.trim().is_empty() && !e.vi.trim().is_empty();
        let mut entries = read(dir).unwrap_or_default();
        entries.retain(filled);
        let terms = terms.iter().map(|t| Entry { en: t.en.clone(), vi: t.vi.clone() });
        // The list comes first, so it wins over the terms.
        let terms: Vec<Entry> = terms.filter(|t| !entries.iter().any(|e| e.en.to_lowercase() == t.en.to_lowercase())).collect();
        entries.extend(terms);
        entries.retain(filled);
        entries.sort_by_key(|e| std::cmp::Reverse(e.en.chars().count()));
        Words { entries }
    }

    /// Why the file in `dir` cannot be used. Fine when there is none.
    pub fn check(dir: &Path) -> Result<(), String> {
        read(dir).map(|_| ())
    }

    /// The Vietnamese when the whole text is one of the words, in any capitals.
    pub fn whole(&self, en: &str) -> Option<&str> {
        self.entries.iter().find(|e| find(e, en, 0, false) == Some((0, en.len()))).map(|e| e.vi.as_str())
    }

    /// The words that occur in the text, as the list writes them, each once,
    /// longest first. A place counts only for the longest word there, and only with
    /// the word's own capitals: the skill "Steel" is not in "a blade of steel".
    pub fn in_text(&self, en: &str) -> Vec<(String, String)> {
        let mut taken: Vec<(usize, usize)> = Vec::new();
        let mut found = Vec::new();
        for entry in &self.entries {
            let mut from = 0;
            let mut here = false;
            while let Some((start, end)) = find(entry, en, from, true) {
                if taken.iter().all(|&(s, e)| end <= s || start >= e) {
                    taken.push((start, end));
                    here = true;
                }
                from = end;
            }
            if here {
                found.push((entry.en.clone(), entry.vi.clone()));
            }
        }
        found.truncate(MOST);
        found
    }
}

fn read(dir: &Path) -> Result<Vec<Entry>, String> {
    match std::fs::read_to_string(dir.join(FILE)) {
        Ok(text) => serde_json::from_str(&text).map_err(|e| format!("words.json is damaged: {e}")),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(vec![]),
        Err(e) => Err(format!("Cannot read words.json: {e}")),
    }
}

/// Where the word stands as a whole word, maybe with an `s`, from `from` on.
fn find(entry: &Entry, text: &str, from: usize, exact: bool) -> Option<(usize, usize)> {
    let word = entry.en.trim();
    let whole = |at: Option<char>| !at.is_some_and(char::is_alphanumeric);
    for (at, _) in text[from..].char_indices() {
        let start = from + at;
        let Some(end) = end_of(word, &text[start..], exact).map(|len| start + len) else { continue };
        let end = end + usize::from(text[end..].starts_with(['s', 'S']) && whole(text[end + 1..].chars().next()));
        if whole(text[..start].chars().next_back()) && whole(text[end..].chars().next()) {
            return Some((start, end));
        }
    }
    None
}

/// How many bytes of `text` the word takes, if the text starts with it.
fn end_of(word: &str, text: &str, exact: bool) -> Option<usize> {
    let mut rest = text.chars();
    for w in word.chars() {
        let t = rest.next()?;
        if !(t == w || !exact && t.to_lowercase().eq(w.to_lowercase())) {
            return None;
        }
    }
    Some(text.len() - rest.as_str().len())
}

#[cfg(test)]
pub(super) mod tests {
    use super::*;

    pub fn words(list: &str, terms: &[(&str, &str)]) -> Words {
        let tmp = tempfile::tempdir().unwrap();
        std::fs::create_dir(tmp.path().join("translations")).unwrap();
        std::fs::write(tmp.path().join(FILE), list).unwrap();
        let terms: Vec<Term> =
            terms.iter().map(|(en, vi)| serde_json::from_value(serde_json::json!({ "en": en, "vi": vi })).unwrap()).collect();
        Words::load(tmp.path(), &terms)
    }

    const LIST: &str = r#"[{"en":"Fire","vi":"Lửa","kind":"skill"},{"en":"Knight","vi":"Hiệp sĩ"},
        {"en":"Holy Knight","vi":"Thánh kỵ sĩ"},{"en":"Potion","vi":"Thuốc"},{"en":"Empty","vi":" "}]"#;

    fn names(words: &Words, text: &str) -> Vec<String> {
        words.in_text(text).into_iter().map(|(en, _)| en).collect()
    }

    #[test]
    fn a_whole_text_is_a_word() {
        let words = words(LIST, &[("the Order", "Hội")]);
        assert_eq!(words.whole("HOLY KNIGHT"), Some("Thánh kỵ sĩ"));
        assert_eq!(words.whole("Potions"), Some("Thuốc"));
        assert_eq!(words.whole("the Order"), Some("Hội"));
        for no in ["Knight of the realm", "Empty", ""] {
            assert_eq!(words.whole(no), None, "{no}");
        }
    }

    #[test]
    fn finds_the_words_in_a_text() {
        let words = words(LIST, &[("the Order", "Hội")]);
        assert_eq!(names(&words, "A Holy Knight casts Fire, then Fire again by the fire."), ["Holy Knight", "Fire"]);
        assert_eq!(names(&words, "Two Knights and a Holy Knight"), ["Holy Knight", "Knight"]);
        assert_eq!(names(&words, "A Firewall and a misfire by the fire"), [""; 0]);
        assert_eq!(names(&words, "Joined the Order in the order given"), ["the Order"]);
        assert_eq!(names(&words, "Đánh ﬁ İ ß Fire"), ["Fire"]);
    }

    #[test]
    fn the_list_wins_over_the_terms() {
        let words = words(LIST, &[("FIRE", "Hỏa"), ("Empty", "Trống")]);
        assert_eq!((words.whole("fire"), words.whole("empty")), (Some("Lửa"), Some("Trống")));
    }

    #[test]
    fn at_most_twelve_are_told() {
        let list: Vec<_> = (0..30).map(|n| serde_json::json!({ "en": format!("Word{n:02}"), "vi": "x" })).collect();
        let text = (0..30).map(|n| format!("Word{n:02} ")).collect::<String>();
        assert_eq!(words(&serde_json::to_string(&list).unwrap(), &[]).in_text(&text).len(), MOST);
    }

    #[test]
    fn a_missing_or_damaged_file_leaves_the_terms() {
        let damaged = words("{oops", &[("Ivory Hall", "Điện Ngà")]);
        assert_eq!(damaged.whole("Ivory Hall"), Some("Điện Ngà"));
        let tmp = tempfile::tempdir().unwrap();
        assert!(Words::check(tmp.path()).is_ok());
        assert!(Words::load(tmp.path(), &[]).whole("Fire").is_none());
        std::fs::create_dir(tmp.path().join("translations")).unwrap();
        std::fs::write(tmp.path().join(FILE), "{oops").unwrap();
        assert!(Words::check(tmp.path()).unwrap_err().contains("damaged"));
    }
}
