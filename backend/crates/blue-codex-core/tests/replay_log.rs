//! Plays the logs of real sittings again through the reader, to see what it would
//! show now. The logs and the script are personal data, so this is ignored by
//! default and prints times, sentence ids and counts only.
//!
//! BLUE_CODEX_LOGS=<logs folder> cargo test --release -p blue-codex-core --test replay_log -- --ignored --nocapture

use blue_codex_core::ocr::Area;
use blue_codex_core::play::{Reader, Script, SeenBubble, Translations};
use serde::Deserialize;
use std::path::Path;
use std::time::Duration;

#[derive(Deserialize)]
struct Row {
    #[serde(default)]
    at: f64,
    read: Option<Vec<Block>>,
}

#[derive(Deserialize)]
struct Block {
    speaker: Option<String>,
    text: String,
    on_paper: bool,
    area: [f32; 4],
}

/// Logs up to version 0.2.0 took the first row of narration for a name.
fn seen(block: &Block) -> SeenBubble {
    let [left, top, right, bottom] = block.area;
    let (speaker, text) = match &block.speaker {
        Some(name) if !block.on_paper => (None, format!("{name} {}", block.text)),
        name => (name.clone(), block.text.clone()),
    };
    SeenBubble { area: Area { left, top, right, bottom }, speaker, text, on_paper: block.on_paper }
}

#[test]
#[ignore = "needs the personal logs and script"]
fn replay_logs() {
    let folder = std::env::var("BLUE_CODEX_LOGS").expect("set BLUE_CODEX_LOGS to a folder with play-*.jsonl");
    let script = Script::load(&Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../data/games/fft")).unwrap();
    // The id stands in for the Vietnamese.
    let rows: Vec<String> = script.lines.iter().flat_map(|l| &l.sentences)
        .map(|s| serde_json::json!({"id": s.id, "en": s.en, "vi": s.id}).to_string()).collect();
    let mut files: Vec<_> = std::fs::read_dir(folder).unwrap().map(|f| f.unwrap().path()).collect();
    files.sort();
    for file in files.iter().filter(|f| f.extension().is_some_and(|e| e == "jsonl")) {
        println!("{}", file.file_name().unwrap().to_string_lossy());
        let text = std::fs::read_to_string(file).unwrap();
        let reads: Vec<Row> = text.lines().filter_map(|l| serde_json::from_str(l).ok()).filter(|r: &Row| r.read.is_some()).collect();
        let (translations, _) = Translations::parse(&rows.join("\n"), &script).unwrap();
        let mut reader = Reader::new(script.clone(), translations, None);
        let mut before = Vec::new();
        for (n, row) in reads.iter().enumerate() {
            // A read like the one before has no row, so it is played again until the next.
            let until = reads.get(n + 1).map_or(row.at + 3.0, |next| next.at).min(row.at + 60.0);
            let mut at = row.at;
            while at < until - 0.05 || at == row.at {
                let view = reader.step(Duration::from_secs_f64(at), row.read.as_ref().unwrap().iter().map(seen).collect());
                let now: Vec<String> = view.subtitles.iter().map(|s| s.text.clone()).collect();
                if now != before {
                    println!("  {at:7.2}  {}", if now.is_empty() { "-".into() } else { now.join(" + ") });
                    before = now;
                }
                at += 0.25;
            }
        }
    }
}
