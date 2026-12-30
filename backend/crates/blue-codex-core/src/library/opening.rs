//! The line on the Library's opening pages: one sentence of a game, in English and
//! Vietnamese. A game names it with `"opening_line": "<sentence id>"` in `game.json`; the
//! words come from the game's own `translations/sentences.jsonl`, so no game's text is
//! ever in the app or its source.

use super::{GameLibrary, is_game_id, read_json};
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct OpeningLine {
    /// The game that the line is from.
    pub title: String,
    pub en: String,
    pub vi: String,
}

/// What `game.json` says about it. Read apart from the Brief, so that a wrong
/// `opening_line` never makes the game itself unreadable.
#[derive(Deserialize)]
struct Chosen {
    title: String,
    opening_line: String,
    /// The day the game was prepared, `YYYY-MM-DD`.
    #[serde(default)]
    created: Option<String>,
}

#[derive(Deserialize)]
struct Sentence {
    id: String,
    en: String,
    vi: String,
}

impl GameLibrary {
    /// The line of the first game that has one: the oldest `created`, then by title; games
    /// without a day come last. A game whose line cannot be found is passed over: the
    /// opening is no place for an error.
    pub fn opening_line(&self) -> Option<OpeningLine> {
        let mut chosen: Vec<_> = std::fs::read_dir(self.dir())
            .ok()?
            .filter_map(|e| e.ok())
            .filter(|e| e.file_name().to_str().is_some_and(is_game_id))
            .filter_map(|e| Some((read_json::<Chosen>(&e.path().join("game.json")).ok()??, e.path())))
            .collect();
        chosen.sort_by(|(a, _), (b, _)| (a.created.is_none(), &a.created, &a.title).cmp(&(b.created.is_none(), &b.created, &b.title)));
        chosen.into_iter().find_map(|(game, dir)| {
            let Sentence { en, vi, .. } = sentence(&dir, &game.opening_line)?;
            Some(OpeningLine { title: game.title, en, vi })
        })
    }
}

fn sentence(dir: &Path, id: &str) -> Option<Sentence> {
    let text = std::fs::read_to_string(dir.join("translations").join("sentences.jsonl")).ok()?;
    text.trim_start_matches('\u{feff}')
        .lines()
        .filter_map(|row| serde_json::from_str::<Sentence>(row).ok())
        .find(|s| s.id == id)
        .map(|s| Sentence { en: s.en.trim().into(), vi: s.vi.trim().into(), ..s })
        .filter(|s| !s.en.is_empty() && !s.vi.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    const LINES: &str = "\u{feff}{\"id\":\"l1.1\",\"en\":\"The last boat never came back.\",\"vi\":\" Chuyến thuyền cuối không bao giờ trở lại. \"}\r\n{ damaged\r\n{\"id\":\"l1.2\",\"en\":\"Good night.\",\"vi\":\"\"}\r\n";

    /// A library of games `(id, game.json)`, all with the same sentences.
    fn library(games: &[(&str, &str)]) -> (tempfile::TempDir, GameLibrary) {
        let tmp = tempfile::tempdir().unwrap();
        for (id, game) in games {
            let dir = tmp.path().join(id);
            fs::create_dir_all(dir.join("translations")).unwrap();
            fs::write(dir.join("game.json"), game).unwrap();
            fs::write(dir.join("translations/sentences.jsonl"), LINES).unwrap();
        }
        let library = GameLibrary::new(tmp.path().into());
        (tmp, library)
    }

    #[test]
    fn finds_the_line_that_the_game_names() {
        let (_tmp, library) = library(&[("thaw", r#"{"title":"The Long Thaw","opening_line":"l1.1"}"#)]);
        let line = library.opening_line().unwrap();
        assert_eq!(line.title, "The Long Thaw");
        assert_eq!(line.en, "The last boat never came back.");
        assert_eq!(line.vi, "Chuyến thuyền cuối không bao giờ trở lại.");
    }

    #[test]
    fn the_first_game_with_a_line_wins() {
        let (_tmp, library) = library(&[
            ("a", r#"{"title":"No day","opening_line":"l1.1"}"#),
            ("b", r#"{"title":"Later","created":"2026-05-02","opening_line":"l1.1"}"#),
            ("c", r#"{"title":"First","created":"2026-01-09","opening_line":"l1.1"}"#),
            ("d", r#"{"title":"Older, without a line","created":"2025-01-01"}"#),
        ]);
        assert_eq!(library.opening_line().unwrap().title, "First");
    }

    #[test]
    fn a_line_that_cannot_be_shown_is_passed_over() {
        let none = [
            ("a", r#"{"title":"No such id","opening_line":"l9.9"}"#),
            ("b", r#"{"title":"No Vietnamese","opening_line":"l1.2"}"#),
            ("c", r#"{"title":"Not text","opening_line":7}"#),
            ("d", "{ damaged"),
        ];
        let (_tmp, few) = library(&none);
        assert_eq!(few.opening_line(), None);
        // The wrong value does not take the game itself away.
        assert!(few.brief("c").is_ok());
        let (_tmp, more) = library(&[&none[..], &[("e", r#"{"title":"Good","opening_line":"l1.1"}"#)]].concat());
        assert_eq!(more.opening_line().unwrap().title, "Good");
    }

    #[test]
    fn no_games_no_line() {
        let tmp = tempfile::tempdir().unwrap();
        assert_eq!(GameLibrary::new(tmp.path().join("games")).opening_line(), None);
    }
}
