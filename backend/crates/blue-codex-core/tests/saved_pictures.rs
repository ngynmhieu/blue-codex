//! Reads the saved still pictures of the real game with Windows OCR and looks
//! every bubble up in the real script. The pictures, the script and the
//! expected answers are personal data, so this is ignored by default. It
//! prints file names, counts and sentence ids only.
#![cfg(windows)]

mod common;

use blue_codex_core::ocr::{OcrEngine, WindowsOcr};
use blue_codex_core::play::{Answer, Bubble, Finder, Script, group};
use std::collections::BTreeMap;
use common::open;
use std::path::Path;

#[test]
#[ignore = "needs the personal pictures and script in data/"]
fn saved_pictures() {
    let data = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../data");
    let pictures = data.join("mockups/play-frames");
    let expected = std::fs::read_to_string(pictures.join("expected.json")).unwrap();
    let expected: BTreeMap<String, Vec<Vec<String>>> = serde_json::from_str(&expected).unwrap();
    let script = Script::load(&data.join("games/fft")).unwrap();
    let finder = Finder::new(&script);
    let mut ocr = WindowsOcr::new().unwrap();

    let (mut right, mut all, mut wrong) = (0, 0, 0);
    for (file, bubbles) in &expected {
        let picture = open(&pictures.join(file));
        let lines = ocr.read(&picture).unwrap();
        let seen = group(&picture, lines);
        let mut found = Vec::new();
        for b in &seen {
            let bubble = Bubble { text: &b.text, speaker: b.speaker.as_deref(), last_line: None };
            let ids = match finder.find(&bubble) {
                Answer::Found(m) => script.lines[m.line].sentences[m.sentences].iter().map(|s| s.id.clone()).collect(),
                _ => vec![],
            };
            println!(
                "{file}: on paper {}, speaker {}, letters {}, found {ids:?}",
                b.on_paper, b.speaker.is_some(), b.text.len()
            );
            if !ids.is_empty() {
                assert!(b.on_paper && b.speaker.is_some(), "{file}: a line without its paper or speaker");
                found.push(ids);
            }
        }
        all += bubbles.len();
        right += bubbles.iter().filter(|b| found.contains(b)).count();
        wrong += found.iter().filter(|f| !bubbles.contains(f)).count();
    }
    println!("right {right} of {all}, wrong {wrong}");
    assert_eq!((right, wrong), (all, 0));
}
