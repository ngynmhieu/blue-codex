//! Tauri commands for Play: a picture in, what to show out.

use crate::state::AppState;
use blue_codex_core::library::GameLibrary;
use blue_codex_core::ocr::{MakeEngine, Picture, WindowsOcr};
use blue_codex_core::play::{GameText, HeroName, Log, Reader, Reading, Session};
use serde::Serialize;
use std::path::Path;
use std::sync::Arc;
use tauri::State;
use tauri::ipc::{InvokeBody, Request};

/// What Play's setup screen shows before you start. A problem is a sentence in
/// its own field, because Play can still start without subtitles.
#[derive(Debug, Default, Serialize)]
pub struct PlayCheck {
    pub sentences: usize,
    pub translated: usize,
    /// Translations left out: they do not match this script.
    pub refused: usize,
    /// Likely longer than two subtitle rows.
    pub too_long: usize,
    /// Why the previous copy of the text is used, if it is.
    pub damaged: Option<String>,
    /// Why there is no text at all.
    pub text_problem: Option<String>,
    /// Why Windows cannot read English.
    pub ocr_problem: Option<String>,
    /// The hero's name in the script.
    pub hero_name: Option<String>,
}

/// Looks at everything Play needs, apart from the capture card.
#[tauri::command(async)]
pub fn check_play(state: State<'_, AppState>, game: String) -> Result<PlayCheck, String> {
    check(&state.library, &game)
}

/// Opens a session on a game and returns its number. `hero` is the name the
/// player gave the hero.
#[tauri::command(async)]
pub fn open_play(state: State<'_, AppState>, game: String, hero: Option<String>) -> Result<u64, String> {
    state.open_play(|| {
        let text = GameText::load(&state.library.game_dir(&game)?)?;
        let hero = hero_name(script_hero(&state.library, &game), hero);
        let make: MakeEngine = Arc::new(|| Ok(Box::new(WindowsOcr::new()?)));
        let session = Session::new(Reader::new(text.script, text.translations, hero), make)?;
        // Play goes on without a log when it cannot be written.
        Ok(session.with_log(Log::create(&state.logs_dir, &game).ok()))
    })
}

/// Takes a game's script and translations from a folder the user picked.
#[tauri::command(async)]
pub fn update_game_text(state: State<'_, AppState>, game: String, source: String) -> Result<PlayCheck, String> {
    GameText::update(&state.library.game_dir(&game)?, Path::new(&source))?;
    check(&state.library, &game)
}

fn check(library: &GameLibrary, game: &str) -> Result<PlayCheck, String> {
    let mut check = PlayCheck {
        ocr_problem: WindowsOcr::new().err(),
        hero_name: script_hero(library, game),
        ..PlayCheck::default()
    };
    match GameText::load(&library.game_dir(game)?) {
        Ok(text) => {
            check.sentences = text.report.translated + text.report.missing;
            check.translated = text.report.translated;
            check.refused = text.report.refused.len();
            check.too_long = text.report.too_long.len();
            check.damaged = text.damaged;
        }
        Err(problem) => check.text_problem = Some(problem),
    }
    Ok(check)
}

fn script_hero(library: &GameLibrary, game: &str) -> Option<String> {
    library.brief(game).ok()?.game.hero_name
}

/// None when there is nothing to swap.
fn hero_name(script: Option<String>, yours: Option<String>) -> Option<HeroName> {
    let (script, yours) = (script?, yours?.trim().to_string());
    (!yours.is_empty() && yours != script).then_some(HeroName { script, yours })
}

/// Reads one picture: grey bytes as the body, its size in the `width` and
/// `height` headers, the session's number in `session`. It runs off the main thread, so the window never waits.
#[tauri::command(async)]
pub fn read_picture(state: State<'_, AppState>, request: Request<'_>) -> Result<Reading, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("The picture must be sent as raw bytes.".into());
    };
    let header = |name| request.headers().get(name).and_then(|v| v.to_str().ok());
    let picture = picture_from(header("width"), header("height"), bytes.clone())?;
    let session = header("session").and_then(|v| v.parse().ok()).ok_or("The picture came without its session.")?;
    state.read(session, picture)
}

/// Ends that session; fine when it is not open any more.
#[tauri::command(async)]
pub fn close_play(state: State<'_, AppState>, session: u64) {
    state.close_play(session);
}

/// Development builds only: opens Play on the fake game's invented script, with
/// one fault built into its reader if asked. Returns the lines to act out.
#[cfg(debug_assertions)]
#[tauri::command(async)]
pub fn open_fake_game(state: State<'_, AppState>, fault: Option<String>) -> Result<fake::FakeGame, String> {
    let mut lines = vec![];
    let session = state.open_play(|| {
        let (session, all) = fake::open(fault.as_deref())?;
        lines = all;
        Ok(session)
    })?;
    Ok(fake::FakeGame { session, lines })
}

pub(super) fn picture_from(width: Option<&str>, height: Option<&str>, bytes: Vec<u8>) -> Result<Picture, String> {
    let size = |value: Option<&str>| value.and_then(|v| v.parse::<u32>().ok());
    match (size(width), size(height)) {
        (Some(width), Some(height)) => Picture::new(width, height, bytes),
        _ => Err("The picture came without its size.".into()),
    }
}

#[cfg(debug_assertions)]
pub mod fake {
    use blue_codex_core::ocr::{MakeEngine, NO_ENGLISH, OcrEngine, Picture, TextLine, WindowsOcr};
    use blue_codex_core::play::{Answer, Match, Reader, Script, Session, Subtitle, Translations, subtitle};
    use serde::Serialize;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicU32, Ordering};
    use std::time::Duration;

    const SCRIPT: &str = include_str!("../../../blue-codex-core/fixtures/fake-game/script/lines.jsonl");
    const VI: &str = include_str!("../../../blue-codex-core/fixtures/fake-game/translations/sentences.jsonl");
    /// The read on which `hang` and `error` strike, once.
    const FAULTY_READ: u32 = 10;

    #[derive(Debug, Clone, Serialize)]
    pub struct FakeLine {
        pub id: String,
        pub speaker: String,
        pub en: String,
        /// Empty for the line that is not translated.
        pub vi: String,
        /// Narration: on the scene, with no bubble and no name.
        pub plain: bool,
    }

    #[derive(Serialize)]
    pub struct FakeGame {
        pub session: u64,
        pub lines: Vec<FakeLine>,
    }

    #[derive(Clone, Copy, PartialEq)]
    enum Fault {
        Slow,
        Hang,
        Error,
    }

    /// Windows OCR with a fault. The count outlives the engine, so a restarted
    /// one works.
    struct FaultyOcr {
        real: WindowsOcr,
        fault: Option<Fault>,
        reads: Arc<AtomicU32>,
    }

    impl OcrEngine for FaultyOcr {
        fn read(&mut self, picture: &Picture) -> Result<Vec<TextLine>, String> {
            let strikes = self.reads.fetch_add(1, Ordering::SeqCst) + 1 == FAULTY_READ;
            match self.fault {
                Some(Fault::Slow) => std::thread::sleep(Duration::from_millis(600)),
                Some(Fault::Hang) if strikes => std::thread::sleep(Duration::from_secs(60)),
                Some(Fault::Error) if strikes => return Err("A made-up failure.".into()),
                _ => {}
            }
            self.real.read(picture)
        }
    }

    pub fn open(fault: Option<&str>) -> Result<(Session, Vec<FakeLine>), String> {
        let fault = match fault {
            None => None,
            Some("no_english") => return Err(NO_ENGLISH.into()),
            Some("slow") => Some(Fault::Slow),
            Some("hang") => Some(Fault::Hang),
            Some("error") => Some(Fault::Error),
            Some(other) => return Err(format!("There is no fault called {other}.")),
        };
        let script = Script::parse(SCRIPT)?;
        let (translations, _) = Translations::parse(VI, &script)?;
        let vi = |line: usize| {
            let whole = Match { line, sentences: 0..script.lines[line].sentences.len(), differences: 0 };
            match subtitle(&script, &translations, &Answer::Found(whole), None) {
                Subtitle::Show { vi, .. } => vi,
                _ => String::new(),
            }
        };
        let lines = script.lines.iter().enumerate().map(|(n, line)| FakeLine {
            id: line.id.clone(),
            speaker: line.speaker.clone(),
            en: line.sentences.iter().map(|s| s.en.as_str()).collect::<Vec<_>>().join(" "),
            vi: vi(n),
            plain: line.plain,
        });
        let lines = lines.collect();
        let reads = Arc::new(AtomicU32::new(0));
        let make: MakeEngine =
            Arc::new(move || Ok(Box::new(FaultyOcr { real: WindowsOcr::new()?, fault, reads: reads.clone() })));
        Ok((Session::new(Reader::new(script, translations, None), make)?, lines))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picture_size_comes_from_the_headers() {
        assert!(picture_from(Some("4"), Some("2"), vec![0; 8]).is_ok());
        for (width, height) in [(None, Some("2")), (Some("4"), None), (Some("four"), Some("2")), (Some("-4"), Some("2")), (Some("5"), Some("2"))] {
            assert!(picture_from(width, height, vec![0; 8]).is_err(), "{width:?} {height:?}");
        }
    }

    fn library(files: &[(&str, &str)]) -> (tempfile::TempDir, GameLibrary) {
        let tmp = tempfile::tempdir().unwrap();
        for (file, text) in files {
            let path = tmp.path().join(file);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, text).unwrap();
        }
        let library = GameLibrary::new(tmp.path().into());
        (tmp, library)
    }

    const GAME: (&str, &str) = ("fft/game.json", r#"{"title":"A game","hero_name":"Ramza"}"#);

    #[test]
    fn a_check_counts_what_is_there() {
        let script = r#"{"id":"l1","speaker":"Cook","sentences":[{"id":"l1.1","en":"No."},{"id":"l1.2","en":"Yes."}]}"#;
        let vi = "{\"id\":\"l1.1\",\"en\":\"No.\",\"vi\":\"Không.\"}\n{\"id\":\"l9\",\"en\":\"No.\",\"vi\":\"Không.\"}";
        let (_tmp, library) = library(&[GAME, ("fft/script/lines.jsonl", script), ("fft/translations/sentences.jsonl", vi)]);
        let check = check(&library, "fft").unwrap();
        assert_eq!((check.sentences, check.translated, check.refused), (2, 1, 1));
        assert_eq!((check.text_problem, check.damaged), (None, None));
        assert_eq!(check.hero_name.as_deref(), Some("Ramza"));
    }

    #[test]
    fn a_check_reports_a_missing_script_and_still_answers() {
        let (_tmp, library) = library(&[GAME]);
        assert!(check(&library, "fft").unwrap().text_problem.unwrap().contains("no script yet"));
    }

    #[test]
    fn a_path_is_not_a_game() {
        let (_tmp, library) = library(&[]);
        for id in ["../fft", "C:/fft", ""] {
            assert!(check(&library, id).is_err(), "{id}");
        }
    }

    #[test]
    fn the_hero_is_swapped_only_for_another_name() {
        let name = |yours: Option<&str>| hero_name(Some("Ramza".into()), yours.map(String::from)).map(|h| h.yours);
        assert_eq!(name(Some(" Hiếu ")).as_deref(), Some("Hiếu"));
        for none in [None, Some(" "), Some("Ramza")] {
            assert_eq!(name(none), None);
        }
        assert!(hero_name(None, Some("Hiếu".into())).is_none());
    }

    #[cfg(debug_assertions)]
    #[test]
    fn the_fake_game_has_its_vietnamese() {
        let lines = fake::open(None).unwrap().1;
        assert_eq!(lines.len(), 17);
        assert!(lines[1].en.ends_with("silver spoon.") && lines[1].vi.ends_with("thìa bạc."));
        assert_eq!(lines.iter().filter(|l| l.vi.is_empty()).count(), 1);
        assert_eq!(lines.iter().filter(|l| l.plain).map(|l| l.id.as_str()).collect::<Vec<_>>(), ["l0016", "l0017"]);
    }

    #[cfg(debug_assertions)]
    #[test]
    fn an_unknown_fault_is_refused() {
        assert!(fake::open(Some("typo")).is_err());
        assert!(fake::open(Some("no_english")).err().unwrap().contains("add English"));
    }
}
