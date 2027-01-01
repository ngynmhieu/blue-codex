//! Looks up areas of still pictures of real menus with Windows OCR. The
//! pictures and what they say are private, so this is ignored by default and
//! prints counts only. With `SHOW=1` it prints the texts, and asks the real
//! model for their Vietnamese.
#![cfg(windows)]

mod common;

use blue_codex_core::lookup::{self, Kept, Ollama, Words};
use blue_codex_core::ocr::{Area, Picture, WindowsOcr};
use serde::Deserialize;
use std::path::Path;
use std::sync::Arc;
use std::time::Instant;

/// What the window adds around the selected area.
const AROUND: f32 = 40.0;
/// Letters that may differ in one text: a button's picture is read as a letter.
const SLIPS: usize = 3;

#[derive(Deserialize)]
struct Case {
    file: String,
    /// Left, top, right, bottom.
    area: [f32; 4],
    texts: Vec<String>,
}

fn cut(picture: &Picture, [left, top, right, bottom]: [f32; 4]) -> (Picture, Area) {
    let (w, h) = (picture.width() as usize, picture.height() as usize);
    let (l, t) = ((left - AROUND).max(0.0) as usize, (top - AROUND).max(0.0) as usize);
    let (r, b) = (((right + AROUND) as usize).min(w), ((bottom + AROUND) as usize).min(h));
    let grey = (t..b).flat_map(|y| picture.grey()[y * w + l..y * w + r].iter().copied()).collect();
    let (x, y) = (l as f32, t as f32);
    (Picture::new((r - l) as u32, (b - t) as u32, grey).unwrap(), Area { left: left - x, top: top - y, right: right - x, bottom: bottom - y })
}

/// Letters to add, drop or change to make one of the other.
fn slips(a: &str, b: &str) -> usize {
    let b: Vec<char> = b.chars().collect();
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, x) in a.chars().enumerate() {
        let mut before = row[0];
        row[0] = i + 1;
        for (j, y) in b.iter().enumerate() {
            let change = before + usize::from(x != *y);
            before = row[j + 1];
            row[j + 1] = change.min(before + 1).min(row[j] + 1);
        }
    }
    row[b.len()]
}

#[test]
#[ignore = "needs the private pictures in data/"]
fn menu_pictures() {
    let data = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../data");
    let pictures = data.join("mockups/menus");
    let cases: Vec<Case> = serde_json::from_str(&std::fs::read_to_string(pictures.join("areas.json")).unwrap()).unwrap();
    let show = std::env::var("SHOW").is_ok();
    let words = Words::load(&pictures, &[]);
    let mut right = 0;
    for (n, case) in cases.iter().enumerate() {
        let (picture, area) = cut(&common::open(&pictures.join(&case.file)), case.area);
        let began = Instant::now();
        let texts = lookup::read(Arc::new(|| Ok(Box::new(WindowsOcr::new()?))), picture, area).unwrap();
        let read_ms = began.elapsed().as_millis();
        let same = texts.len() == case.texts.len() && texts.iter().zip(&case.texts).all(|(t, en)| slips(&t.en, en) <= SLIPS);
        right += usize::from(same);
        println!("{n} {}: {}, {} texts, read in {read_ms} ms", case.file, if same { "right" } else { "WRONG" }, texts.len());
        if show {
            let answer = lookup::answer(texts, &words, &mut Kept::load(None), &mut Ollama::default(), &|| true);
            for f in &answer.found {
                println!("   {}{} | {}", if f.heading { "# " } else { "" }, f.en, f.vi);
            }
            println!("   {:?}, {} ms in all", answer.problem, began.elapsed().as_millis());
        }
    }
    println!("{right} of {} areas right", cases.len());
    assert_eq!(right, cases.len());
}
