//! One sitting of Play: reads each picture on a worker thread, and replaces
//! the reader's engine when it hangs or fails.

use super::bubbles::{SeenBubble, group};
use super::reader::{Reader, View};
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
        })
    }

    /// Reads one picture. It always answers within the time limit.
    pub fn read(&mut self, picture: Picture) -> Reading {
        if self.failures >= FAILURES_TO_TELL && self.last_try.elapsed() < self.wait {
            return self.failed();
        }
        self.last_try = Instant::now();
        match self.ask(picture) {
            Some(answer) => {
                self.failures = 0;
                self.view = self.reader.step(self.began.elapsed(), answer.seen);
                let ocr_ms = answer.ocr.as_millis() as u32;
                Reading { view: self.view.clone(), ocr_ms, restarts: self.restarts, problem: None }
            }
            None => {
                self.worker = None;
                self.restarts += 1;
                self.failures += 1;
                self.failed()
            }
        }
    }

    /// The worker's answer, or nothing when it hangs, fails or cannot start.
    fn ask(&mut self, picture: Picture) -> Option<Answer> {
        if self.worker.is_none() {
            self.worker = (self.start)(self.make.clone()).ok();
        }
        let worker = self.worker.as_ref()?;
        // When the thread is gone, both of these fail at once.
        let _ = worker.pictures.send(picture);
        worker.answers.recv_timeout(self.limit).ok()?.ok()
    }

    /// One failure is forgiven. After that nothing is known to be on screen,
    /// so nothing is shown.
    fn failed(&self) -> Reading {
        Reading {
            view: if self.failures == 1 { self.view.clone() } else { View::default() },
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
