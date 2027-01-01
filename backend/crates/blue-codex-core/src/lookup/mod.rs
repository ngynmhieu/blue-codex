//! Lookup: from an area of the game's picture to its Vietnamese, for text that
//! is not in the script: skills, items, help texts. The words come from
//! Windows' reader, the Vietnamese from the game's own words, from an earlier
//! answer, or from a small model on this PC (ADR-0044). It knows nothing about
//! Play. See backend/docs/modules/lookup.md.

mod kept;
mod ollama;
mod rows;
mod words;

pub use kept::Kept;
pub use ollama::Ollama;
pub use rows::Text;
pub(crate) use words::FILE as WORDS_FILE;
pub use words::Words;

use crate::ocr::{Area, MakeEngine, OcrEngine, Picture, TextLine};
use serde::Serialize;
use std::sync::mpsc::channel;
use std::time::Duration;

/// Windows' reader takes a few hundredths of a second; longer means it hangs.
const READ_LIMIT: Duration = Duration::from_secs(3);
const NOT_READ: &str = "The text could not be read in time. Drag again to retry.";

/// The model behind a small interface, so another one can take its place.
pub trait Translator: Send {
    fn model(&self) -> &str;
    /// An error is a sentence for the screen. Gives up, with any error, soon
    /// after `wanted` says no.
    fn translate(&mut self, en: &str, told: &[(String, String)], wanted: &dyn Fn() -> bool) -> Result<String, String>;
}

/// A text in the area and its Vietnamese.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Found {
    pub en: String,
    pub vi: String,
    /// In the pixels of the picture that was sent.
    pub area: Area,
    pub rows: u32,
    pub heading: bool,
    /// How high its capital letters are, in the same pixels.
    pub capital: f32,
}

#[derive(Debug, Default, PartialEq, Serialize)]
pub struct Answer {
    /// Empty when no words are there.
    pub found: Vec<Found>,
    /// Why the rest is missing, as a sentence.
    pub problem: Option<String>,
}

/// The texts inside the area. A fresh reader works on its own thread: one that
/// hangs cannot be stopped, so it is left behind.
pub fn read(make: MakeEngine, picture: Picture, area: Area) -> Result<Vec<Text>, String> {
    read_within(READ_LIMIT, make, picture, area)
}

fn read_within(limit: Duration, make: MakeEngine, picture: Picture, area: Area) -> Result<Vec<Text>, String> {
    let (send, receive) = channel();
    let work = move || {
        let _ = send.send(make().and_then(|mut engine| read_twice(&mut *engine, &picture, area)));
    };
    std::thread::Builder::new().name("lookup".into()).spawn(work).map_err(|e| e.to_string())?;
    receive.recv_timeout(limit).unwrap_or_else(|_| Err(NOT_READ.into()))
}

/// A word that is cut out tightly is often read only at twice the size. Long
/// rows are read better as they are, so that comes first.
fn read_twice(engine: &mut dyn OcrEngine, picture: &Picture, area: Area) -> Result<Vec<Text>, String> {
    let texts = rows::texts(engine.read(picture)?, area);
    if !texts.is_empty() {
        return Ok(texts);
    }
    let lines: Vec<TextLine> = engine.read(&picture.doubled())?;
    let mut texts = rows::texts(lines, area.times(2.0));
    for text in &mut texts {
        text.area = text.area.times(0.5);
        text.capital *= 0.5;
    }
    Ok(texts)
}

/// Fills in what is known, then asks the model for the rest, top to bottom.
/// It stops at the first problem, or when the answer is no longer wanted, and
/// gives what it has.
pub fn answer(
    texts: Vec<Text>,
    words: &Words,
    kept: &mut Kept,
    translator: &mut dyn Translator,
    wanted: &dyn Fn() -> bool,
) -> Answer {
    let model = translator.model().to_string();
    let mut problem = None;
    let mut found = Vec::new();
    for Text { en, area, rows, heading, capital } in texts {
        let told = words.in_text(&en);
        let line = told_line(&told);
        let known = words.whole(&en).or_else(|| kept.find(&en, &model, &line)).map(String::from);
        let vi = known.or_else(|| {
            if problem.is_some() || !wanted() {
                return None;
            }
            match translator.translate(&en, &told, wanted) {
                Ok(vi) => {
                    kept.add(&en, &vi, &model, &line);
                    Some(vi)
                }
                Err(why) => {
                    problem = Some(why);
                    None
                }
            }
        });
        if let Some(vi) = vi {
            found.push(Found { en, vi, area, rows, heading, capital });
        }
    }
    // The answer matters more than keeping it.
    let _ = kept.save();
    Answer { found, problem }
}

/// The words as the model is told them, and as they are kept with the answer.
fn told_line(told: &[(String, String)]) -> String {
    told.iter().map(|(en, vi)| format!("{en} = {vi}")).collect::<Vec<_>>().join("; ")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ocr::Word;
    use std::cell::Cell;
    use std::sync::Arc;

    const AREA: Area = Area { left: 10.0, top: 10.0, right: 90.0, bottom: 40.0 };

    /// Reads "Heal", but only in a picture of at least this width.
    struct Near(u32);

    impl OcrEngine for Near {
        fn read(&mut self, picture: &Picture) -> Result<Vec<TextLine>, String> {
            if picture.width() < self.0 {
                return Ok(vec![]);
            }
            let k = picture.width() as f32 / 100.0;
            let area = Area { left: 20.0, top: 15.0, right: 60.0, bottom: 35.0 }.times(k);
            Ok(vec![TextLine { words: vec![Word { text: "Heal".into(), area }] }])
        }
    }

    fn picture() -> Picture {
        Picture::new(100, 50, vec![0; 5000]).unwrap()
    }

    #[test]
    fn a_word_is_read_at_twice_the_size_when_nothing_was_found() {
        for width in [100, 200] {
            let read = read(Arc::new(move || Ok(Box::new(Near(width)))), picture(), AREA).unwrap();
            assert_eq!(read.len(), 1);
            assert_eq!(read[0].area, Area { left: 20.0, top: 15.0, right: 60.0, bottom: 35.0 });
        }
        assert!(read(Arc::new(|| Ok(Box::new(Near(999)))), picture(), AREA).unwrap().is_empty());
    }

    #[test]
    fn a_reader_that_hangs_or_fails_gives_a_sentence() {
        let hangs: MakeEngine = Arc::new(|| {
            std::thread::sleep(Duration::from_secs(5));
            Err("late".into())
        });
        assert_eq!(read_within(Duration::from_millis(50), hangs, picture(), AREA).unwrap_err(), NOT_READ);
        assert_eq!(read(Arc::new(|| Err("No English.".into())), picture(), AREA).unwrap_err(), "No English.");
    }

    /// Answers with the English in brackets, and fails on "Broken".
    #[derive(Default)]
    struct Pretend {
        asked: Vec<(String, String)>,
    }

    impl Translator for Pretend {
        fn model(&self) -> &str {
            "pretend"
        }

        fn translate(&mut self, en: &str, told: &[(String, String)], _: &dyn Fn() -> bool) -> Result<String, String> {
            self.asked.push((en.into(), told_line(told)));
            if en == "Broken" { Err("It broke.".into()) } else { Ok(format!("[{en}]")) }
        }
    }

    fn texts(all: &[&str]) -> Vec<Text> {
        all.iter().map(|en| Text { en: en.to_string(), area: AREA, rows: 1, heading: false, capital: 20.0 }).collect()
    }

    fn vietnamese(answer: &Answer) -> Vec<&str> {
        answer.found.iter().map(|f| f.vi.as_str()).collect()
    }

    #[test]
    fn the_model_is_asked_only_for_what_is_not_known() {
        let words = words::tests::words(r#"[{"en":"Fire","vi":"Lửa"}]"#, &[]);
        let mut kept = Kept::load(None);
        let mut model = Pretend::default();
        let all = ["Fire", "Casts Fire", "Heal"];
        let first = answer(texts(&all), &words, &mut kept, &mut model, &|| true);
        assert_eq!(vietnamese(&first), ["Lửa", "[Casts Fire]", "[Heal]"]);
        assert_eq!(model.asked, [("Casts Fire".into(), "Fire = Lửa".into()), ("Heal".into(), String::new())]);
        let again = answer(texts(&all), &words, &mut kept, &mut model, &|| true);
        assert_eq!((again, model.asked.len()), (first, 2));
    }

    #[test]
    fn what_was_found_around_a_problem_is_given_and_kept() {
        let tmp = tempfile::tempdir().unwrap();
        let words = words::tests::words(r#"[{"en":"Fire","vi":"Lửa"}]"#, &[]);
        let mut model = Pretend::default();
        let got = answer(texts(&["Heal", "Broken", "Wait", "Fire"]), &words, &mut Kept::load(Some(tmp.path())), &mut model, &|| true);
        assert_eq!((vietnamese(&got), got.problem.as_deref()), (vec!["[Heal]", "Lửa"], Some("It broke.")));
        assert_eq!(model.asked.len(), 2, "nothing more is asked after a problem");
        assert!(Kept::load(Some(tmp.path())).find("Heal", "pretend", "").is_some());
    }

    #[test]
    fn it_stops_when_the_answer_is_not_wanted() {
        let left = Cell::new(2);
        let wanted = || left.replace(left.get() - 1) > 0;
        let mut model = Pretend::default();
        answer(texts(&["One", "Two", "Three", "Four"]), &Words::default(), &mut Kept::load(None), &mut model, &wanted);
        assert_eq!(model.asked.len(), 2);
    }
}
