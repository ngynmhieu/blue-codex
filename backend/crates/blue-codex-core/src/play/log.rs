//! A record of one sitting of Play: what was read from the pictures and what was
//! shown for it. It holds game text, so it stays on this computer.

use super::bubbles::SeenBubble;
use super::reader::{Reason, View};
use serde::Serialize;
use std::fs::File;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// Older logs are deleted when a new one begins.
const LOGS_TO_KEEP: usize = 10;

/// Writes `play-<milliseconds since 1970>.jsonl`. A row that cannot be written is
/// left out: the log must never disturb the game.
pub struct Log {
    file: File,
    /// What the last row said, without its time.
    last: String,
}

#[derive(Serialize)]
struct Row<'a> {
    /// Seconds since the session began.
    at: f64,
    /// Time the OCR took.
    ocr_ms: u32,
    /// The picture's size.
    picture: (u32, u32),
    read: &'a [Read<'a>],
    shown: &'a [Subtitle<'a>],
    marks: &'a [Mark<'a>],
}

#[derive(Serialize)]
struct Read<'a> {
    speaker: Option<&'a str>,
    text: &'a str,
    on_paper: bool,
    /// Left, top, right, bottom.
    area: [i32; 4],
}

#[derive(Serialize)]
struct Subtitle<'a> {
    speaker: &'a str,
    text: &'a str,
}

#[derive(Serialize)]
struct Mark<'a> {
    reason: Reason,
    ids: &'a [String],
}

impl Log {
    /// Begins a log in `folder`, and deletes the oldest ones there.
    pub fn create(folder: &Path, game: &str) -> std::io::Result<Log> {
        std::fs::create_dir_all(folder)?;
        let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis();
        let file = File::create(folder.join(format!("play-{now}.jsonl")))?;
        let mut logs = logs(folder);
        logs.sort();
        for old in logs.iter().rev().skip(LOGS_TO_KEEP) {
            let _ = std::fs::remove_file(old);
        }
        let mut log = Log { file, last: String::new() };
        log.write(&serde_json::json!({ "game": game, "began": now as u64 }));
        Ok(log)
    }

    /// One read. A read that says the same as the one before adds nothing.
    pub fn read(&mut self, at: Duration, ocr_ms: u32, picture: (u32, u32), seen: &[SeenBubble], view: &View) {
        let shown: Vec<Subtitle> =
            view.subtitles.iter().map(|s| Subtitle { speaker: &s.speaker, text: &s.text }).collect();
        let marks: Vec<Mark> = view.marks.iter().map(|m| Mark { reason: m.reason, ids: &m.ids }).collect();
        let texts: Vec<_> = seen.iter().map(|s| (&s.speaker, &s.text, s.on_paper)).collect();
        let says = serde_json::to_string(&(texts, &shown, &marks)).unwrap_or_default();
        if says == self.last {
            return;
        }
        self.last = says;
        let read: Vec<Read> = seen
            .iter()
            .map(|s| Read {
                speaker: s.speaker.as_deref(),
                text: &s.text,
                on_paper: s.on_paper,
                area: [s.area.left, s.area.top, s.area.right, s.area.bottom].map(|v| v.round() as i32),
            })
            .collect();
        self.write(&Row { at: seconds(at), ocr_ms, picture, read: &read, shown: &shown, marks: &marks });
    }

    /// A read that gave no answer.
    pub fn failed(&mut self, at: Duration, why: &str) {
        self.last.clear();
        self.write(&serde_json::json!({ "at": seconds(at), "failed": why }));
    }

    fn write(&mut self, row: &impl Serialize) {
        if let Ok(row) = serde_json::to_string(row) {
            // One call per row, so a row is there as soon as it happened.
            let _ = self.file.write_all((row + "\n").as_bytes());
        }
    }
}

fn seconds(at: Duration) -> f64 {
    at.as_millis() as f64 / 1000.0
}

/// Only this program's own logs.
fn logs(folder: &Path) -> Vec<PathBuf> {
    let Ok(files) = std::fs::read_dir(folder) else { return vec![] };
    let ours = |p: &PathBuf| {
        let name = p.file_name().unwrap_or_default().to_string_lossy();
        let number = name.strip_prefix("play-").and_then(|n| n.strip_suffix(".jsonl"));
        number.is_some_and(|n| n.len() == 13 && n.bytes().all(|b| b.is_ascii_digit()))
    };
    files.flatten().map(|f| f.path()).filter(ours).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ocr::Area;
    use serde_json::Value;

    fn seen(text: &str, left: f32) -> SeenBubble {
        let area = Area { left, top: 2.4, right: 30.0, bottom: 40.0 };
        SeenBubble { area, speaker: Some("Cook".into()), text: text.into(), on_paper: true }
    }

    fn rows(folder: &Path) -> Vec<Value> {
        let text = std::fs::read_to_string(&logs(folder)[0]).unwrap();
        text.lines().map(|l| serde_json::from_str(l).unwrap()).collect()
    }

    #[test]
    fn writes_what_was_read_once() {
        let tmp = tempfile::tempdir().unwrap();
        let mut log = Log::create(&tmp.path().join("logs"), "fake").unwrap();
        let view = View::default();
        let ms = Duration::from_millis;
        log.read(ms(250), 40, (1920, 1080), &[seen("The soup", 10.0)], &view);
        log.read(ms(500), 41, (1920, 1080), &[seen("The soup", 11.0)], &view);
        log.read(ms(750), 42, (1920, 1080), &[seen("The soup is ready.", 11.0)], &view);
        let rows = rows(&tmp.path().join("logs"));
        assert_eq!(rows.len(), 3);
        assert_eq!(rows[0]["game"], "fake");
        assert_eq!((&rows[1]["at"], &rows[1]["ocr_ms"]), (&0.25.into(), &40.into()));
        assert_eq!(rows[1]["read"][0]["area"], serde_json::json!([10, 2, 30, 40]));
        assert_eq!((&rows[2]["read"][0]["text"], &rows[2]["read"][0]["speaker"]), (&"The soup is ready.".into(), &"Cook".into()));
    }

    #[test]
    fn a_failure_is_written_and_so_is_the_read_after_it() {
        let tmp = tempfile::tempdir().unwrap();
        let mut log = Log::create(tmp.path(), "fake").unwrap();
        let view = View::default();
        log.read(Duration::ZERO, 40, (2, 2), &[seen("No.", 1.0)], &view);
        log.failed(Duration::from_secs(1), "broken");
        log.read(Duration::from_secs(2), 40, (2, 2), &[seen("No.", 1.0)], &view);
        let rows = rows(tmp.path());
        assert_eq!((rows.len(), &rows[2]["failed"]), (4, &"broken".into()));
    }

    #[test]
    fn keeps_the_newest_logs_and_touches_nothing_else() {
        let tmp = tempfile::tempdir().unwrap();
        for n in 0..12 {
            std::fs::write(tmp.path().join(format!("play-10000000000{n:02}.jsonl")), "").unwrap();
        }
        std::fs::write(tmp.path().join("play-notes.jsonl"), "").unwrap();
        Log::create(tmp.path(), "fake").unwrap();
        assert_eq!(logs(tmp.path()).len(), LOGS_TO_KEEP);
        assert!(!tmp.path().join("play-1000000000002.jsonl").exists());
        assert!(tmp.path().join("play-1000000000003.jsonl").exists());
        assert!(tmp.path().join("play-notes.jsonl").exists());
    }
}
