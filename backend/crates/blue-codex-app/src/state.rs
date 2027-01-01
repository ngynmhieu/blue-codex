//! App state shared by the commands, and where its files live on disk.

use blue_codex_core::library::{games_dir, GameLibrary};
use blue_codex_core::lookup::Ollama;
use blue_codex_core::ocr::Picture;
use blue_codex_core::play::{Reading, Session};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};

/// Everything the commands share. Lives in Tauri's managed state.
pub struct AppState {
    pub library: GameLibrary,
    /// Where Play writes what it read.
    pub logs_dir: PathBuf,
    play: Mutex<Play>,
    /// Translates text outside the script. Apart from `play`, so a slow model
    /// never holds the subtitles.
    translator: Mutex<Ollama>,
    /// How many areas were asked for; only the last one is still wanted.
    asked: AtomicU64,
}

/// The open Play session, if any. Sessions are numbered, so that a read or a
/// close sent for an older one cannot touch the one that is open now.
#[derive(Default)]
struct Play {
    /// The last number given out.
    number: u64,
    session: Option<Session>,
}

impl AppState {
    pub fn new(paths: AppPaths) -> Self {
        Self { library: GameLibrary::new(paths.games_dir), logs_dir: paths.logs_dir, play: Mutex::default(), translator: Mutex::default(), asked: AtomicU64::new(0) }
    }

    /// Held for the whole read, so reads and closing take turns.
    fn play(&self) -> MutexGuard<'_, Play> {
        self.play.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Closes the open session, if any, makes a new one and returns its number.
    /// The number is given out first: when a newer open came meanwhile, that one
    /// stays and this session is dropped.
    pub fn open_play(&self, make: impl FnOnce() -> Result<Session, String>) -> Result<u64, String> {
        let number = {
            let mut play = self.play();
            play.number += 1;
            play.session = None;
            play.number
        };
        let session = make()?;
        let mut play = self.play();
        if play.number == number {
            play.session = Some(session);
        }
        Ok(number)
    }

    /// Fine when that session is not open any more.
    pub fn close_play(&self, number: u64) {
        let mut play = self.play();
        if play.number == number {
            play.session = None;
        }
    }

    /// Ends what was asked before, and gives a way to see whether this is still
    /// the last one.
    pub fn ask(&self) -> impl Fn() -> bool + '_ {
        let mine = self.asked.fetch_add(1, Ordering::SeqCst) + 1;
        move || self.asked.load(Ordering::SeqCst) == mine
    }

    /// One text at a time; an older one gives way within a moment.
    pub fn translator(&self) -> MutexGuard<'_, Ollama> {
        self.translator.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn read(&self, number: u64, picture: Picture) -> Result<Reading, String> {
        let mut play = self.play();
        let current = play.number == number;
        match &mut play.session {
            Some(session) if current => Ok(session.read(picture)),
            _ => Err("Play is not open.".into()),
        }
    }
}

/// Where Blue Codex keeps the user's files.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AppPaths {
    /// One folder per game, each with its Brief.
    pub games_dir: PathBuf,
    /// One file per sitting of Play. It holds game text.
    pub logs_dir: PathBuf,
}

/// `app_data_dir` is `%APPDATA%\dev.hieu.bluecodex`.
pub fn app_paths(app_data_dir: &Path) -> AppPaths {
    AppPaths { games_dir: games_dir(app_data_dir), logs_dir: app_data_dir.join("logs") }
}

#[cfg(test)]
mod tests {
    use super::*;
    use blue_codex_core::ocr::{OcrEngine, TextLine};
    use blue_codex_core::play::{Reader, Script, Translations};
    use std::sync::Arc;

    struct Blind;

    impl OcrEngine for Blind {
        fn read(&mut self, _: &Picture) -> Result<Vec<TextLine>, String> {
            Ok(vec![])
        }
    }

    fn state() -> AppState {
        AppState::new(AppPaths { games_dir: "games".into(), logs_dir: "logs".into() })
    }

    fn session() -> Session {
        let script = Script::parse(r#"{"id":"l1","speaker":"Cook","sentences":[{"id":"l1.1","en":"No."}]}"#).unwrap();
        let translations = Translations::parse("", &script).unwrap().0;
        Session::new(Reader::new(script, translations, None), Arc::new(|| Ok(Box::new(Blind)))).unwrap()
    }

    fn read(state: &AppState, number: u64) -> Result<Reading, String> {
        state.read(number, Picture::new(2, 2, vec![0; 4]).unwrap())
    }

    #[test]
    fn a_late_close_leaves_the_new_session_open() {
        let state = state();
        let first = state.open_play(|| Ok(session())).unwrap();
        let second = state.open_play(|| Ok(session())).unwrap();
        state.close_play(first);
        assert!(read(&state, second).is_ok());
        state.close_play(second);
        assert_eq!(read(&state, second).err().as_deref(), Some("Play is not open."));
    }

    #[test]
    fn an_older_open_that_finishes_last_leaves_the_new_session_open() {
        let state = state();
        let mut newer = 0;
        let older = state
            .open_play(|| {
                newer = state.open_play(|| Ok(session()))?;
                Ok(session())
            })
            .unwrap();
        assert!(older < newer);
        state.close_play(older);
        assert!(read(&state, newer).is_ok());
    }

    #[test]
    fn a_session_that_fails_to_open_leaves_none() {
        let state = state();
        let first = state.open_play(|| Ok(session())).unwrap();
        assert!(state.open_play(|| Err("No script.".into())).is_err());
        assert!(read(&state, first).is_err());
    }

    #[test]
    fn a_read_for_an_older_session_is_refused() {
        let state = state();
        let first = state.open_play(|| Ok(session())).unwrap();
        let second = state.open_play(|| Ok(session())).unwrap();
        assert_eq!(read(&state, first).err().as_deref(), Some("Play is not open."));
        assert_ne!(first, second);
    }

    #[test]
    fn only_the_last_area_is_wanted() {
        let state = state();
        let first = state.ask();
        assert!(first());
        let second = state.ask();
        assert_eq!((first(), second()), (false, true));
    }

    #[test]
    fn games_and_logs_live_in_the_app_data_folder() {
        let data = Path::new("C:/Users/x/AppData/Roaming/Dữ liệu");
        assert_eq!(app_paths(data).games_dir, data.join("games"));
        assert_eq!(app_paths(data).logs_dir, data.join("logs"));
    }
}
