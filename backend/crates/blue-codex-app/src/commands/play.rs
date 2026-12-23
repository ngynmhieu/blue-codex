//! Tauri commands for Play: a picture in, what to show out.

use crate::state::AppState;
use blue_codex_core::ocr::Picture;
use blue_codex_core::play::Reading;
use tauri::State;
use tauri::ipc::{InvokeBody, Request};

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
    let (session, lines) = fake::open(fault.as_deref())?;
    Ok(fake::FakeGame { session: state.open_play(session), lines })
}

fn picture_from(width: Option<&str>, height: Option<&str>, bytes: Vec<u8>) -> Result<Picture, String> {
    let size = |value: Option<&str>| value.and_then(|v| v.parse::<u32>().ok());
    match (size(width), size(height)) {
        (Some(width), Some(height)) => Picture::new(width, height, bytes),
        _ => Err("The picture came without its size.".into()),
    }
}

#[cfg(debug_assertions)]
pub mod fake {
    use blue_codex_core::ocr::{NO_ENGLISH, OcrEngine, Picture, TextLine, WindowsOcr};
    use blue_codex_core::play::{Answer, MakeEngine, Match, Reader, Script, Session, Subtitle, Translations, subtitle};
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

    #[cfg(debug_assertions)]
    #[test]
    fn the_fake_game_has_its_vietnamese() {
        let lines = fake::open(None).unwrap().1;
        assert_eq!(lines.len(), 15);
        assert!(lines[1].en.ends_with("silver spoon.") && lines[1].vi.ends_with("thìa bạc."));
        assert_eq!(lines.iter().filter(|l| l.vi.is_empty()).count(), 1);
    }

    #[cfg(debug_assertions)]
    #[test]
    fn an_unknown_fault_is_refused() {
        assert!(fake::open(Some("typo")).is_err());
        assert!(fake::open(Some("no_english")).err().unwrap().contains("add English"));
    }
}
