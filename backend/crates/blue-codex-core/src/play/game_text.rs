//! A game's text on disk: its script, its Vietnamese and its word list, with the copy that
//! was there before the last update, in case the new one is damaged.
//!
//! An update is first copied to `.text-copy`, checked there, and renamed to
//! `.text-new`. From then on it only moves files, and whoever comes next
//! finishes the moves if the app was closed in the middle.

use super::script::Script;
use super::translations::{LoadReport, Translations};
use crate::lookup::{WORDS_FILE, Words};
use std::fs;
use std::path::Path;
use std::sync::{Mutex, MutexGuard, PoisonError};

const SCRIPT: &str = "script/lines.jsonl";
const FILES: [&str; 4] = [SCRIPT, "translations/sentences.jsonl", "translations/speakers.json", WORDS_FILE];
const PREVIOUS: &str = "text.previous";
const COPY: &str = ".text-copy";
const NEW: &str = ".text-new";
const OTHER_GAME: &str = "These translations are for another game or an older script.";

/// Loads and updates take turns, because both move files.
static TURN: Mutex<()> = Mutex::new(());

fn my_turn() -> MutexGuard<'static, ()> {
    TURN.lock().unwrap_or_else(PoisonError::into_inner)
}

pub struct GameText {
    pub script: Script,
    pub translations: Translations,
    pub report: LoadReport,
    /// Why the previous copy was used, if it was.
    pub damaged: Option<String>,
}

impl GameText {
    /// Falls back to the previous copy when the current one does not load.
    pub fn load(game_dir: &Path) -> Result<GameText, String> {
        let _turn = my_turn();
        finish_update(game_dir)?;
        open(game_dir).or_else(|damaged| match open(&game_dir.join(PREVIOUS)) {
            Ok(previous) => Ok(GameText { damaged: Some(damaged), ..previous }),
            Err(_) => Err(damaged),
        })
    }

    /// Takes the script and translations from `source`, a folder with the
    /// game's id as its name. Without translations, speakers' names or words there, the
    /// present ones stay. Nothing changes unless the new text loads. The text in use becomes
    /// the previous copy, unless it is damaged and that copy is not.
    pub fn update(game_dir: &Path, source: &Path) -> Result<LoadReport, String> {
        let name = |path: &Path| path.file_name().unwrap_or_default().to_string_lossy().into_owned();
        let (from, to) = (name(source), name(game_dir));
        if from != to {
            return Err(format!("That folder is for \"{from}\", not \"{to}\"."));
        }
        let real = |path: &Path| fs::canonicalize(path).map_err(|e| format!("Cannot open {}: {e}", path.display()));
        if real(source)? == real(game_dir)? {
            return Err("That is the game's folder inside Blue Codex. Pick the folder with the new text.".into());
        }
        if !source.join(SCRIPT).is_file() {
            return Err(format!("That folder has no {SCRIPT}, so there is no text to take."));
        }
        let _turn = my_turn();
        finish_update(game_dir)?;
        let copy = game_dir.join(COPY);
        let report = prepare(game_dir, source, &copy).inspect_err(|_| {
            let _ = fs::remove_dir_all(&copy);
        })?;
        let previous = game_dir.join(PREVIOUS);
        let keep = open(game_dir).is_err() && open(&previous).is_ok();
        let make_room = if keep { remove_current(game_dir) } else { remove(&previous) };
        make_room.and_then(|()| fs::rename(&copy, game_dir.join(NEW))).map_err(failed)?;
        finish_update(game_dir)?;
        Ok(report)
    }
}

fn failed(e: std::io::Error) -> String {
    format!("Could not update the game's text: {e}")
}

/// Copies the new text next to the old and makes sure that it loads.
fn prepare(game_dir: &Path, source: &Path, copy: &Path) -> Result<LoadReport, String> {
    // A damaged word list in use does not count: looking things up works without it.
    Words::check(source)?;
    remove(copy).map_err(failed)?;
    for file in FILES {
        let newest = [source, game_dir].map(|dir| dir.join(file)).into_iter().find(|path| path.is_file());
        if let Some(from) = newest {
            let to = copy.join(file);
            to.parent().map_or(Ok(()), fs::create_dir_all).and_then(|()| fs::copy(from, to)).map_err(failed)?;
        }
    }
    open(copy).map(|text| text.report)
}

/// Moves a checked update into place, file by file. Does nothing when there is
/// none; safe to run again after it was cut short.
fn finish_update(game_dir: &Path) -> Result<(), String> {
    let new = game_dir.join(NEW);
    if !new.is_dir() {
        return Ok(());
    }
    for file in FILES {
        let (from, to) = (new.join(file), game_dir.join(file));
        if from.is_file() {
            if to.is_file() {
                move_file(&to, &game_dir.join(PREVIOUS).join(file)).map_err(failed)?;
            }
            move_file(&from, &to).map_err(failed)?;
        }
    }
    remove(&new).map_err(failed)
}

fn move_file(from: &Path, to: &Path) -> std::io::Result<()> {
    to.parent().map_or(Ok(()), fs::create_dir_all)?;
    fs::rename(from, to)
}

/// Removes the text in use, so that finishing an update has nothing to keep.
fn remove_current(game_dir: &Path) -> std::io::Result<()> {
    let files = FILES.map(|file| game_dir.join(file));
    files.iter().filter(|file| file.is_file()).try_for_each(fs::remove_file)
}

fn remove(dir: &Path) -> std::io::Result<()> {
    if dir.exists() { fs::remove_dir_all(dir) } else { Ok(()) }
}

fn open(dir: &Path) -> Result<GameText, String> {
    let script = Script::load(dir)?;
    if script.lines.is_empty() {
        return Err("The script is empty.".into());
    }
    let (translations, report) = Translations::load(dir, &script)?;
    if report.translated == 0 && !report.refused.is_empty() {
        return Err(OTHER_GAME.into());
    }
    Ok(GameText { script, translations, report, damaged: None })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    const VI: &str = "translations/sentences.jsonl";

    fn script(en: &str) -> String {
        serde_json::json!({ "id": "l1", "speaker": "Cook", "sentences": [{ "id": "l1.1", "en": en }] }).to_string()
    }

    fn vietnamese(en: &str, vi: &str) -> String {
        serde_json::json!({ "id": "l1.1", "en": en, "vi": vi }).to_string()
    }

    fn write(dir: &Path, file: &str, text: &str) {
        let path = dir.join(file);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }

    fn put(dir: &Path, en: &str, vi: Option<&str>) {
        write(dir, SCRIPT, &script(en));
        if let Some(vi) = vi {
            write(dir, VI, &vietnamese(en, vi));
        }
    }

    /// The installed game, with "Halt!" translated, and an empty source.
    fn setup() -> (tempfile::TempDir, PathBuf, PathBuf) {
        let tmp = tempfile::tempdir().unwrap();
        let (game, source) = (tmp.path().join("app/fft"), tmp.path().join("new/fft"));
        put(&game, "Halt!", Some("Đứng lại!"));
        fs::create_dir_all(&source).unwrap();
        (tmp, game, source)
    }

    fn english(text: &GameText) -> &str {
        &text.script.lines[0].sentences[0].en
    }

    /// Every file under `dir` with its bytes.
    fn all(dir: &Path) -> Vec<(PathBuf, Vec<u8>)> {
        let mut found = vec![];
        for entry in fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                found.extend(all(&path));
            } else {
                found.push((path.clone(), fs::read(&path).unwrap()));
            }
        }
        found.sort();
        found
    }

    #[test]
    fn loads_script_and_translations() {
        let (_tmp, game, _) = setup();
        let text = GameText::load(&game).unwrap();
        assert_eq!((english(&text), text.report.translated, text.damaged.as_deref()), ("Halt!", 1, None));
    }

    #[test]
    fn a_game_without_translations_loads() {
        let (_tmp, game, _) = setup();
        fs::remove_dir_all(game.join("translations")).unwrap();
        let report = GameText::load(&game).unwrap().report;
        assert_eq!((report.translated, report.missing), (0, 1));
    }

    #[test]
    fn a_damaged_file_falls_back_to_the_previous_copy() {
        let (_tmp, game, _) = setup();
        write(&game, VI, "{oops");
        let alone = GameText::load(&game).err().unwrap();
        assert!(alone.contains("damaged at line 1"), "{alone}");
        put(&game.join(PREVIOUS), "Halt!", Some("Dừng lại!"));
        let text = GameText::load(&game).unwrap();
        assert_eq!((text.report.translated, text.damaged), (1, Some(alone)));
    }

    #[test]
    fn translations_for_another_script_count_as_damaged() {
        let (_tmp, game, _) = setup();
        write(&game, VI, &vietnamese("Who goes there?", "Ai đó?"));
        assert_eq!(GameText::load(&game).err().as_deref(), Some(OTHER_GAME));
    }

    #[test]
    fn an_empty_script_is_damaged() {
        let (_tmp, game, _) = setup();
        write(&game, SCRIPT, "");
        assert_eq!(GameText::load(&game).err().as_deref(), Some("The script is empty."));
    }

    #[test]
    fn an_update_replaces_both_and_keeps_the_old() {
        let (_tmp, game, source) = setup();
        for (en, before) in [("Stop!", "Halt!"), ("Wait!", "Stop!")] {
            put(&source, en, Some("Khoan!"));
            assert_eq!(GameText::update(&game, &source).unwrap().translated, 1);
            assert_eq!(english(&GameText::load(&game).unwrap()), en);
            assert_eq!(english(&open(&game.join(PREVIOUS)).unwrap()), before);
        }
        assert!(!game.join(COPY).exists() && !game.join(NEW).exists());
    }

    #[test]
    fn a_damaged_update_changes_nothing() {
        let (_tmp, game, source) = setup();
        let before = all(&game);
        put(&source, "Stop!", None);
        for bad in ["{oops", &vietnamese("Who goes there?", "Ai đó?")] {
            write(&source, VI, bad);
            assert!(GameText::update(&game, &source).is_err());
            assert_eq!(all(&game), before);
        }
    }

    #[test]
    fn an_update_for_another_game_is_refused() {
        let (tmp, game, _) = setup();
        let other = tmp.path().join("new/zelda");
        put(&other, "Stop!", None);
        assert_eq!(GameText::update(&game, &other).err().as_deref(), Some("That folder is for \"zelda\", not \"fft\"."));
    }

    #[test]
    fn an_update_from_the_game_folder_itself_is_refused() {
        let (_tmp, game, _) = setup();
        assert!(GameText::update(&game, &game).unwrap_err().contains("inside Blue Codex"));
        assert!(GameText::load(&game).is_ok());
    }

    #[test]
    fn an_update_without_a_script_is_refused() {
        let (_tmp, game, source) = setup();
        write(&source, VI, &vietnamese("Halt!", "Dừng lại!"));
        assert!(GameText::update(&game, &source).unwrap_err().contains("no script/lines.jsonl"));
    }

    #[test]
    fn an_update_without_translations_keeps_the_present_ones() {
        let (_tmp, game, source) = setup();
        put(&source, "Halt!", None);
        assert_eq!(GameText::update(&game, &source).unwrap().translated, 1);
        assert_eq!(GameText::load(&game).unwrap().report.translated, 1);
    }

    #[test]
    fn an_update_brings_the_speakers_names() {
        let (_tmp, game, source) = setup();
        put(&source, "Halt!", Some("Đứng lại!"));
        write(&source, "translations/speakers.json", r#"{"Cook": "Đầu bếp"}"#);
        GameText::update(&game, &source).unwrap();
        assert_eq!(GameText::load(&game).unwrap().translations.speaker("Cook"), "Đầu bếp");
        // An update without them keeps them; a damaged one changes nothing.
        fs::remove_file(source.join("translations/speakers.json")).unwrap();
        GameText::update(&game, &source).unwrap();
        write(&source, "translations/speakers.json", "{oops");
        assert!(GameText::update(&game, &source).is_err());
        assert_eq!(GameText::load(&game).unwrap().translations.speaker("Cook"), "Đầu bếp");
    }

    #[test]
    fn an_update_brings_the_games_words() {
        let (_tmp, game, source) = setup();
        let words = |vi: &str| format!(r#"[{{"en":"Fire","vi":"{vi}"}}]"#);
        let fire = || Words::load(&game, &[]).whole("Fire").map(String::from);
        put(&source, "Halt!", None);
        write(&source, WORDS_FILE, &words("Lửa"));
        GameText::update(&game, &source).unwrap();
        assert_eq!(fire().as_deref(), Some("Lửa"));
        write(&source, WORDS_FILE, "{oops");
        assert!(GameText::update(&game, &source).unwrap_err().contains("words.json"));
        fs::remove_file(source.join(WORDS_FILE)).unwrap();
        GameText::update(&game, &source).unwrap();
        assert_eq!(fire().as_deref(), Some("Lửa"));
        // A damaged list that is in use never stands in the way.
        write(&game, WORDS_FILE, "{oops");
        assert!(GameText::update(&game, &source).is_ok());
    }

    #[test]
    fn an_update_cut_short_is_finished_by_the_next_load() {
        // Closed after the first file was moved in; the second still waits.
        let (_tmp, game, _) = setup();
        fs::remove_file(game.join(SCRIPT)).unwrap();
        write(&game, SCRIPT, &script("Stop!"));
        write(&game.join(NEW), VI, &vietnamese("Stop!", "Khoan!"));
        let text = GameText::load(&game).unwrap();
        assert_eq!((english(&text), text.report.translated, text.damaged.as_deref()), ("Stop!", 1, None));
        assert!(!game.join(NEW).exists());
    }

    #[test]
    fn an_update_over_a_damaged_text_keeps_the_last_good_copy() {
        let (_tmp, game, source) = setup();
        put(&game.join(PREVIOUS), "Wait!", Some("Khoan!"));
        write(&game, VI, "{oops");
        put(&source, "Stop!", Some("Dừng lại!"));
        GameText::update(&game, &source).unwrap();
        assert_eq!(english(&GameText::load(&game).unwrap()), "Stop!");
        assert_eq!(english(&open(&game.join(PREVIOUS)).unwrap()), "Wait!");
    }

    #[test]
    fn loads_at_the_same_time_finish_an_update_together() {
        for _ in 0..20 {
            let (_tmp, game, _) = setup();
            put(&game.join(NEW), "Stop!", Some("Dừng lại!"));
            std::thread::scope(|s| {
                let loads: Vec<_> = (0..8).map(|_| s.spawn(|| GameText::load(&game))).collect();
                for load in loads {
                    let text = load.join().unwrap().unwrap();
                    assert_eq!((english(&text), text.damaged.as_deref()), ("Stop!", None));
                }
            });
        }
    }

    #[test]
    fn a_missing_current_copy_still_loads() {
        let (_tmp, game, _) = setup();
        fs::remove_dir_all(game.join("script")).unwrap();
        put(&game.join(PREVIOUS), "Halt!", Some("Đứng lại!"));
        assert_eq!(english(&GameText::load(&game).unwrap()), "Halt!");
    }
}
