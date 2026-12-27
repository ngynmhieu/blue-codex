//! One sitting of Play: reads each picture on a worker thread, and replaces
//! the reader's engine when it hangs or fails.

use super::bubbles::{SeenBubble, group};
use super::log::Log;
use super::reader::{Heard, Reader, View};
use crate::ocr::{OcrEngine, Picture};
use serde::Serialize;
use std::sync::Arc;
use std::sync::mpsc::{Receiver, Sender, channel};
use std::time::{Duration, Instant};

/// A read that takes longer counts as hung.
const READ_LIMIT: Duration = Duration::from_secs(1);
/// Failed reads in a row before the user is told and tries slow down.
const FAILURES_TO_TELL: u32 = 3;
/// Time between tries after that. A hung thread cannot be stopped, so they
/// must not pile up.
const SLOW_TRIES: Duration = Duration::from_secs(5);
const STOPPED: &str = "Reading the text stopped. Trying again.";

/// Makes a fresh engine. It is called on the thread that will use it.
pub type MakeEngine = Arc<dyn Fn() -> Result<Box<dyn OcrEngine>, String> + Send + Sync>;

/// The answer to one picture.
#[derive(Debug, Clone, Serialize)]
pub struct Reading {
    pub view: View,
    /// Every text on the screen and what became of it.
    pub heard: Vec<Heard>,
    /// Time the OCR took; 0 when it gave no answer.
    pub ocr_ms: u32,
    /// Engines replaced since the session began.
    pub restarts: u32,
    /// A sentence for the user while reading does not work.
    pub problem: Option<String>,
}

pub struct Session {
    reader: Reader,
    make: MakeEngine,
    worker: Option<Worker>,
    began: Instant,
    /// The last good view.
    view: View,
    restarts: u32,
    failures: u32,
    last_try: Instant,
    limit: Duration,
    wait: Duration,
    start: fn(MakeEngine) -> std::io::Result<Worker>,
    log: Option<Log>,
}

/// A thread with its own engine. Dropping this drops the channels: a late
/// answer then has nowhere to go, and the thread ends by itself.
struct Worker {
    pictures: Sender<Picture>,
    answers: Receiver<Result<Answer, String>>,
}

struct Answer {
    seen: Vec<SeenBubble>,
    ocr: Duration,
}

impl Session {
    /// Fails with the engine's own sentence when no engine can be made.
    pub fn new(reader: Reader, make: MakeEngine) -> Result<Session, String> {
        make()?;
        let now = Instant::now();
        Ok(Session {
            reader,
            make,
            worker: None,
            began: now,
            view: View::default(),
            restarts: 0,
            failures: 0,
            last_try: now,
            limit: READ_LIMIT,
            wait: SLOW_TRIES,
            start: Worker::start,
            log: None,
        })
    }

    /// Records every read from now on.
    pub fn with_log(mut self, log: Option<Log>) -> Session {
        self.log = log;
        self
    }

    /// Reads one picture. It always answers within the time limit.
    pub fn read(&mut self, picture: Picture) -> Reading {
        if self.failures >= FAILURES_TO_TELL && self.last_try.elapsed() < self.wait {
            return self.failed();
        }
        self.last_try = Instant::now();
        let size = (picture.width(), picture.height());
        match self.ask(picture) {
            Ok(answer) => {
                self.failures = 0;
                let ocr_ms = answer.ocr.as_millis() as u32;
                let at = self.began.elapsed();
                let seen = self.log.is_some().then(|| answer.seen.clone());
                self.view = self.reader.step(at, answer.seen);
                if let (Some(log), Some(seen)) = (&mut self.log, seen) {
                    log.read(at, ocr_ms, size, &seen, &self.view);
                }
                Reading { view: self.view.clone(), heard: self.reader.heard(), ocr_ms, restarts: self.restarts, problem: None }
            }
            Err(why) => {
                if let Some(log) = &mut self.log {
                    log.failed(self.began.elapsed(), &why);
                }
                self.worker = None;
                self.restarts += 1;
                self.failures += 1;
                self.failed()
            }
        }
    }

    /// The worker's answer, or why there is none: it hangs, fails or cannot start.
    fn ask(&mut self, picture: Picture) -> Result<Answer, String> {
        let worker = match self.worker.take() {
            Some(worker) => worker,
            None => (self.start)(self.make.clone()).map_err(|e| e.to_string())?,
        };
        let worker = self.worker.insert(worker);
        // When the thread is gone, both of these fail at once.
        let _ = worker.pictures.send(picture);
        worker.answers.recv_timeout(self.limit).map_err(|e| e.to_string())?
    }

    /// One failure is forgiven. After that nothing is known to be on screen,
    /// so nothing is shown.
    fn failed(&self) -> Reading {
        Reading {
            view: if self.failures == 1 { self.view.clone() } else { View::default() },
            heard: vec![],
            ocr_ms: 0,
            restarts: self.restarts,
            problem: (self.failures >= FAILURES_TO_TELL).then(|| STOPPED.to_string()),
        }
    }

    #[cfg(test)]
    fn running(&self) -> bool {
        self.worker.is_some()
    }
}

impl Worker {
    fn start(make: MakeEngine) -> std::io::Result<Worker> {
        let (pictures, inbox) = channel::<Picture>();
        let (outbox, answers) = channel();
        std::thread::Builder::new().name("ocr".into()).spawn(move || {
            let mut engine = match make() {
                Ok(engine) => engine,
                Err(e) => {
                    let _ = outbox.send(Err(e));
                    return;
                }
            };
            for picture in inbox {
                let began = Instant::now();
                let answer = engine.read(&picture).map(|lines| {
                    let ocr = began.elapsed();
                    Answer { seen: group(&picture, lines), ocr }
                });
                if outbox.send(answer).is_err() {
                    return;
                }
            }
        })?;
        Ok(Worker { pictures, answers })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ocr::{Area, TextLine, Word};
    use crate::play::script::Script;
    use crate::play::translations::Translations;
    use std::sync::atomic::{AtomicUsize, Ordering};

    const SCRIPT: &str = include_str!("../../fixtures/fake-game/script/lines.jsonl");
    const VI: &str = include_str!("../../fixtures/fake-game/translations/sentences.jsonl");
    const LIMIT: Duration = Duration::from_millis(100);

    #[derive(Clone, Copy)]
    enum Does {
        Reads(&'static str),
        /// Answers with this text, but only after three times the limit.
        Hangs(&'static str),
        Fails,
    }
    use Does::*;

    const SOUP: &str = "The soup is ready, so call everyone to the long table.";
    const SOUP_VI: &str = "Súp xong rồi, gọi mọi người ra bàn dài đi.";
    const CAT: &str = "That cat has never liked me.";

    /// Does one thing per read, going on where the last engine stopped.
    struct Scripted(Arc<AtomicUsize>, &'static [Does]);

    impl OcrEngine for Scripted {
        fn read(&mut self, _: &Picture) -> Result<Vec<TextLine>, String> {
            let n = self.0.fetch_add(1, Ordering::SeqCst);
            let text = match self.1[n.min(self.1.len() - 1)] {
                Reads(text) => text,
                Hangs(text) => {
                    std::thread::sleep(LIMIT * 3);
                    text
                }
                Fails => return Err("broken".into()),
            };
            let area = Area { left: 10.0, top: 10.0, right: 190.0, bottom: 30.0 };
            Ok(vec![TextLine { words: vec![Word { text: text.into(), area }] }])
        }
    }

    fn session(does: &'static [Does]) -> Session {
        let script = Script::parse(SCRIPT).unwrap();
        let translations = Translations::parse(VI, &script).unwrap().0;
        let count = Arc::new(AtomicUsize::new(0));
        let make: MakeEngine = Arc::new(move || Ok(Box::new(Scripted(count.clone(), does))));
        let mut session = Session::new(Reader::new(script, translations, None), make).unwrap();
        session.limit = LIMIT;
        session.wait = LIMIT * 2;
        session
    }

    fn read(session: &mut Session) -> Reading {
        session.read(Picture::new(200, 40, vec![180; 8000]).unwrap())
    }

    fn texts(reading: &Reading) -> Vec<&str> {
        reading.view.subtitles.iter().map(|s| s.text.as_str()).collect()
    }

    #[test]
    fn the_fake_game_loads() {
        let script = Script::parse(SCRIPT).unwrap();
        let (_, report) = Translations::parse(VI, &script).unwrap();
        assert_eq!((script.lines.len(), report.missing), (15, 1));
        assert_eq!((report.refused.len(), report.too_long.len()), (0, 0));
    }

    #[test]
    fn returns_what_the_reader_shows() {
        let mut s = session(&[Reads(SOUP)]);
        assert!(texts(&read(&mut s)).is_empty());
        let second = read(&mut s);
        assert_eq!(texts(&second), [SOUP_VI]);
        assert_eq!((second.restarts, second.problem), (0, None));
    }

    #[test]
    fn the_log_has_the_english_its_vietnamese_and_the_failure() {
        let tmp = tempfile::tempdir().unwrap();
        let mut s = session(&[Reads(SOUP), Reads(SOUP), Fails]).with_log(Some(Log::create(tmp.path(), "fake").unwrap()));
        for _ in 0..3 {
            read(&mut s);
        }
        let file = std::fs::read_dir(tmp.path()).unwrap().next().unwrap().unwrap().path();
        let text = std::fs::read_to_string(file).unwrap();
        let rows: Vec<&str> = text.lines().collect();
        assert_eq!(rows.len(), 4);
        assert!(rows[1].contains(SOUP) && !rows[1].contains(SOUP_VI));
        assert!(rows[2].contains(SOUP_VI) && rows[2].contains("[200,40]"));
        assert!(rows[3].contains(r#""failed":"broken""#));
    }

    #[test]
    fn a_missing_engine_is_an_error_when_opening() {
        let script = Script::parse(SCRIPT).unwrap();
        let translations = Translations::parse(VI, &script).unwrap().0;
        let make: MakeEngine = Arc::new(|| Err("No English.".into()));
        let opened = Session::new(Reader::new(script, translations, None), make);
        assert_eq!(opened.err().as_deref(), Some("No English."));
    }

    #[test]
    fn a_hanging_read_restarts_the_engine() {
        let mut s = session(&[Reads(SOUP), Hangs(SOUP), Reads(SOUP)]);
        read(&mut s);
        let began = Instant::now();
        assert_eq!(read(&mut s).restarts, 1);
        assert!(began.elapsed() < LIMIT * 2);
        assert_eq!(texts(&read(&mut s)), [SOUP_VI]);
    }

    #[test]
    fn a_late_answer_is_thrown_away() {
        let mut s = session(&[Hangs(CAT), Hangs(CAT), Reads(SOUP)]);
        read(&mut s);
        read(&mut s);
        std::thread::sleep(LIMIT * 3); // both late answers are in by now
        for _ in 0..4 {
            assert!(texts(&read(&mut s)).iter().all(|t| *t == SOUP_VI));
        }
        assert_eq!(texts(&read(&mut s)), [SOUP_VI]);
    }

    #[test]
    fn the_subtitle_survives_one_failure_not_two() {
        let mut s = session(&[Reads(SOUP), Reads(SOUP), Fails, Fails, Reads(SOUP)]);
        read(&mut s);
        read(&mut s);
        let first = read(&mut s);
        assert_eq!((texts(&first), first.restarts), (vec![SOUP_VI], 1));
        assert!(texts(&read(&mut s)).is_empty());
        assert_eq!(texts(&read(&mut s)), [SOUP_VI]);
    }

    #[test]
    fn a_thread_that_cannot_start_is_a_failed_read() {
        let mut s = session(&[Reads(SOUP)]);
        s.start = |_| Err(std::io::Error::other("no threads left"));
        assert_eq!((read(&mut s).restarts, read(&mut s).restarts), (1, 2));
        assert_eq!(read(&mut s).problem.as_deref(), Some(STOPPED));
    }

    #[test]
    fn three_failures_are_reported() {
        let mut s = session(&[Fails, Fails, Fails, Reads(SOUP)]);
        assert_eq!(read(&mut s).problem, None);
        assert_eq!(read(&mut s).problem, None);
        assert_eq!(read(&mut s).problem.as_deref(), Some(STOPPED));
        // No new try until the wait is over.
        let waiting = read(&mut s);
        assert_eq!((waiting.problem.as_deref(), waiting.restarts), (Some(STOPPED), 3));
        assert!(!s.running());
        std::thread::sleep(LIMIT * 2);
        assert_eq!(read(&mut s).problem, None);
        assert_eq!(texts(&read(&mut s)), [SOUP_VI]);
    }
}
