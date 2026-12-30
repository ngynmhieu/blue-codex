//! The user's games: one folder per game under the app data dir
//! (`games/<id>/`, ADR-0016), each holding its Brief (ADR-0019). The Brief is
//! read-only once in place: the Library lists the games and the Brief page
//! shows one. This module writes two things: a game's cover light map
//! (`cover.rs`) and a whole game folder copied in by an import (`import.rs`).

pub mod brief;
pub mod cover;
pub mod import;
pub mod opening;

pub use cover::{CoverSettings, COVER_H, COVER_W};
pub use opening::OpeningLine;
pub use brief::{Address, ArcNote, Brief, Chapter, Character, GameInfo, GameSummary, Scene, Term};

use brief::{CharactersFile, SummariesFile, TermsFile};
use serde::de::DeserializeOwned;
use std::path::{Path, PathBuf};

/// Games live in the app data folder, never in the source tree.
pub fn games_dir(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("games")
}

/// A game id is its folder name: lower-case letters, digits, `-` and `_`.
pub fn is_game_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_')
}

/// Reads the games folder.
pub struct GameLibrary {
    dir: PathBuf,
}

impl GameLibrary {
    pub fn new(games_dir: PathBuf) -> Self {
        Self { dir: games_dir }
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    /// Every folder with a `game.json`, by title. A game whose files cannot
    /// be read is still listed, with its error, so it does not vanish.
    pub fn list(&self) -> Vec<GameSummary> {
        let Ok(entries) = std::fs::read_dir(&self.dir) else { return vec![] };
        let mut games: Vec<GameSummary> = entries
            .filter_map(|e| e.ok())
            .filter(|e| e.path().join("game.json").is_file())
            .filter_map(|e| e.file_name().into_string().ok())
            .filter(|id| is_game_id(id))
            .map(|id| match self.brief(&id) {
                Ok(b) => {
                let cover = b.cover.clone();
                GameSummary {
                    id,
                    title: b.game.title,
                    characters: b.characters.len(),
                    terms: b.terms.len(),
                    scenes: b.chapters.iter().map(|c| c.scenes.len()).sum(),
                    error: None,
                    cover,
                }
            }
                Err(error) => GameSummary { title: id.clone(), id, characters: 0, terms: 0, scenes: 0, error: Some(error), cover: None },
            })
            .collect();
        games.sort_by(|a, b| a.title.cmp(&b.title));
        games
    }

    /// One game's Brief. A missing knowledge file means that part is empty
    /// (a game can exist before its Brief is written); a broken one is an
    /// error naming the file.
    pub fn brief(&self, id: &str) -> Result<Brief, String> {
        if !is_game_id(id) {
            return Err(format!("not a game id: {id}"));
        }
        let dir = self.dir.join(id);
        let game_file = dir.join("game.json");
        let mut game: GameInfo = read_json(&game_file)?
            .ok_or_else(|| format!("There is no game \"{id}\". Put its folder at {}", dir.display()))?;
        game.id = id.to_string();
        let knowledge = dir.join("knowledge");
        let characters = read_json::<CharactersFile>(&knowledge.join("characters.json"))?.map_or_else(Vec::new, |f| f.characters);
        let terms = read_json::<TermsFile>(&knowledge.join("terms.json"))?.map_or_else(Vec::new, |f| f.terms);
        let chapters = read_json::<SummariesFile>(&knowledge.join("summaries.json"))?.map_or_else(Vec::new, |f| f.chapters);
        Ok(Brief { game, characters, terms, chapters, cover: self.cover_settings(id) })
    }
}

/// `Ok(None)` when the file does not exist.
fn read_json<T: DeserializeOwned>(path: &Path) -> Result<Option<T>, String> {
    let text = match std::fs::read_to_string(path) {
        Ok(t) => t,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(format!("cannot read {}: {e}", path.display())),
    };
    serde_json::from_str(&text).map(Some).map_err(|e| format!("{} is not valid: {e}", path.display()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn write(dir: &Path, rel: &str, text: &str) {
        let p = dir.join(rel);
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, text).unwrap();
    }

    fn sample(dir: &Path) {
        write(dir, "fft/game.json", r#"{"id":"ignored","title":"Final Fantasy Tactics","card":"A war story.","register":"cổ trang","hero_name":"Ramza"}"#);
        write(
            dir,
            "fft/knowledge/characters.json",
            r#"{"_about":"x","characters":[{"name":"Delita","description":"A commoner.",
               "arc":[{"since":"c1-partings","note":"Believed dead."}],
               "addresses":[{"to":"Ramza","vi_self":"tớ","vi_other":"cậu"},
                            {"to":"Ramza","since":"c1-partings","vi_self":"ta","vi_other":"cậu","note":"cooler"}]}]}"#,
        );
        write(dir, "fft/knowledge/terms.json", r#"{"terms":[{"en":"Zodiac Braves","vi":"Dũng sĩ Hoàng Đạo","kind":"legend"},{"en":"Akademy","vi":"Học viện Quân sự"}]}"#);
        write(
            dir,
            "fft/knowledge/summaries.json",
            r#"{"chapters":[{"id":"c1","title":"Chapter 1","story_so_far":"After the war.",
               "scenes":[{"id":"c1-to-battle","title":"To Battle","summary":"First fight."},{"id":"c1-partings","title":"Partings"}]}]}"#,
        );
    }

    #[test]
    fn games_dir_is_in_app_data() {
        let data = Path::new("C:/Users/Hiếu/AppData/Roaming/dev.hieu.bluecodex");
        assert_eq!(games_dir(data), data.join("games"));
    }

    #[test]
    fn game_ids_are_plain_folder_names() {
        assert!(is_game_id("fft"));
        assert!(is_game_id("ff-tactics_2"));
        for bad in ["", "..", "a/b", "a\\b", "FFT", "fft ", &"a".repeat(65)] {
            assert!(!is_game_id(bad), "{bad:?}");
        }
    }

    #[test]
    fn reads_a_whole_brief() {
        let tmp = tempfile::tempdir().unwrap();
        sample(tmp.path());
        let b = GameLibrary::new(tmp.path().into()).brief("fft").unwrap();
        assert_eq!(b.game.id, "fft");
        assert_eq!(b.game.title, "Final Fantasy Tactics");
        assert_eq!(b.game.register.as_deref(), Some("cổ trang"));
        assert_eq!(b.game.hero_name.as_deref(), Some("Ramza"));
        assert_eq!(b.characters[0].arc[0].since, "c1-partings");
        assert_eq!(b.characters[0].addresses[1].since.as_deref(), Some("c1-partings"));
        assert_eq!(b.characters[0].addresses[0].since, None);
        assert_eq!(b.terms[1].kind, None);
        assert_eq!(b.chapters[0].scenes[1].summary, "");
    }

    #[test]
    fn missing_knowledge_files_are_empty_parts() {
        let tmp = tempfile::tempdir().unwrap();
        write(tmp.path(), "new-game/game.json", r#"{"title":"New game"}"#);
        let b = GameLibrary::new(tmp.path().into()).brief("new-game").unwrap();
        assert!(b.characters.is_empty() && b.terms.is_empty() && b.chapters.is_empty());
    }

    #[test]
    fn errors_name_the_problem() {
        let tmp = tempfile::tempdir().unwrap();
        sample(tmp.path());
        write(tmp.path(), "fft/knowledge/terms.json", "{ not json");
        let lib = GameLibrary::new(tmp.path().into());
        assert!(lib.brief("fft").unwrap_err().contains("terms.json is not valid"));
        assert!(lib.brief("nope").unwrap_err().contains("There is no game \"nope\""));
        assert!(lib.brief("../x").unwrap_err().starts_with("not a game id"));
    }

    #[test]
    fn lists_games_with_counts_and_keeps_broken_ones() {
        let tmp = tempfile::tempdir().unwrap();
        sample(tmp.path());
        write(tmp.path(), "broken/game.json", "{");
        write(tmp.path(), "no-game-file/knowledge/terms.json", r#"{"terms":[]}"#);
        let games = GameLibrary::new(tmp.path().into()).list();
        assert_eq!(games.len(), 2);
        let fft = games.iter().find(|g| g.id == "fft").unwrap();
        assert_eq!((fft.characters, fft.terms, fft.scenes, fft.error.as_deref()), (1, 2, 2, None));
        let broken = games.iter().find(|g| g.id == "broken").unwrap();
        assert!(broken.error.as_deref().unwrap().contains("game.json is not valid"));
    }

    #[test]
    fn no_games_folder_means_no_games() {
        let tmp = tempfile::tempdir().unwrap();
        assert!(GameLibrary::new(tmp.path().join("games")).list().is_empty());
    }
}
