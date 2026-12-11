//! Translates every test line with each model in turn, one line per call so
//! the time is per line, and records what came back.

use super::fixture::EvalLine;
use crate::llm::{translate_lines, LineIn, LlmProvider};
use async_trait::async_trait;
use serde::{Deserialize, Serialize};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EvalOutput {
    pub line_id: String,
    pub model_id: String,
    pub vi: Option<String>,
    pub error: Option<String>,
    pub ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EvalRun {
    pub id: String,
    pub created: String,
    pub models: Vec<String>,
    pub outputs: Vec<EvalOutput>,
}

/// Puts a model on the GPU (or reaches its server) and hands back a client
/// for it. One model at a time: asking for the next one replaces the last.
#[async_trait]
pub trait ModelHost: Send + Sync {
    async fn provider_for(&self, model_id: &str) -> Result<Box<dyn LlmProvider>, String>;
}

/// Runs every line through each model in order. A model that cannot be
/// loaded gets an error on every line and the run moves on. `progress` is
/// called with `(model_id, done, total)` after each line.
pub async fn run_models(
    host: &dyn ModelHost,
    lines: &[EvalLine],
    models: &[String],
    mut progress: impl FnMut(&str, usize, usize),
) -> Vec<EvalOutput> {
    let total = lines.len();
    let mut outputs = Vec::with_capacity(total * models.len());
    for model_id in models {
        progress(model_id, 0, total);
        let provider = match host.provider_for(model_id).await {
            Ok(p) => p,
            Err(e) => {
                outputs.extend(lines.iter().map(|l| EvalOutput {
                    line_id: l.id.clone(),
                    model_id: model_id.clone(),
                    vi: None,
                    error: Some(format!("model not available: {e}")),
                    ms: 0,
                }));
                progress(model_id, total, total);
                continue;
            }
        };
        for (i, line) in lines.iter().enumerate() {
            let input = LineIn {
                id: line.id.clone(),
                speaker: Some(line.speaker.clone()),
                listener: line.listener.clone(),
                text: line.en.clone(),
            };
            let started = Instant::now();
            let result = translate_lines(provider.as_ref(), &line.context, std::slice::from_ref(&input)).await;
            let ms = elapsed_ms(started);
            let (vi, error) = match result {
                Ok(mut glosses) => match glosses.pop() {
                    Some(Ok(g)) => (Some(g.vi), None),
                    Some(Err(e)) => (None, Some(e.to_string())),
                    None => (None, Some("model returned nothing".to_string())),
                },
                Err(e) => (None, Some(e.to_string())),
            };
            outputs.push(EvalOutput { line_id: line.id.clone(), model_id: model_id.clone(), vi, error, ms });
            progress(model_id, i + 1, total);
        }
    }
    outputs
}

/// Whole milliseconds, rounded up, so a line that ran is never 0 ms.
fn elapsed_ms(started: Instant) -> u64 {
    let micros = started.elapsed().as_micros();
    micros.div_ceil(1000).max(1) as u64
}

/// A filesystem-safe, sortable id plus an ISO time for `created`, both UTC:
/// `20261206-193012-045` and `2026-12-06T19:30:12Z`.
pub fn run_stamp(now: SystemTime) -> (String, String) {
    let since = now.duration_since(UNIX_EPOCH).unwrap_or_default();
    let secs = since.as_secs();
    let (y, m, d) = civil_from_days((secs / 86_400) as i64);
    let (hh, mm, ss) = ((secs % 86_400) / 3600, (secs % 3600) / 60, secs % 60);
    let id = format!("{y:04}{m:02}{d:02}-{hh:02}{mm:02}{ss:02}-{:03}", since.subsec_millis());
    let created = format!("{y:04}-{m:02}-{d:02}T{hh:02}:{mm:02}:{ss:02}Z");
    (id, created)
}

/// Days since 1970-01-01 to a proleptic Gregorian date (Howard Hinnant's algorithm).
fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    let y = yoe + era * 400 + i64::from(m <= 2);
    (y, m, d)
}

/// Run ids come back from the page; only accept what `run_stamp` makes.
pub fn is_run_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 32 && id.chars().all(|c| c.is_ascii_digit() || c == '-')
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::eval::fixture::LineKind;
    use crate::llm::{ChatRequest, LlmError, TranslationContext};
    use std::sync::{Arc, Mutex};
    use std::time::Duration;

    /// Answers each one-line request with a gloss for that line's id; errors
    /// on any line whose text contains `fail_on`.
    struct FakeProvider {
        model: String,
        fail_on: Option<String>,
    }

    #[async_trait]
    impl LlmProvider for FakeProvider {
        async fn chat(&self, req: ChatRequest) -> Result<String, LlmError> {
            let user = &req.messages.last().unwrap().content;
            let lines_json = user.split("## Lines to translate\n").nth(1).unwrap();
            let lines: Vec<LineIn> = serde_json::from_str(lines_json).unwrap();
            assert_eq!(lines.len(), 1, "one line per call");
            if self.fail_on.as_deref().is_some_and(|f| lines[0].text.contains(f)) {
                return Err(LlmError::Unreachable("connection reset".into()));
            }
            tokio::time::sleep(Duration::from_micros(200)).await;
            let g = serde_json::json!({ "glosses": [{ "id": lines[0].id, "speaker": null, "vi": format!("{}:{}", self.model, lines[0].text), "notes": null }] });
            Ok(g.to_string())
        }
    }

    #[derive(Default)]
    struct FakeHost {
        calls: Mutex<Vec<String>>,
        missing: Vec<String>,
        fail_on: Option<String>,
    }

    #[async_trait]
    impl ModelHost for FakeHost {
        async fn provider_for(&self, model_id: &str) -> Result<Box<dyn LlmProvider>, String> {
            self.calls.lock().unwrap().push(model_id.to_string());
            if self.missing.iter().any(|m| m == model_id) {
                return Err(format!("{model_id} has no local file or endpoint"));
            }
            Ok(Box::new(FakeProvider { model: model_id.to_string(), fail_on: self.fail_on.clone() }))
        }
    }

    fn lines(n: usize) -> Vec<EvalLine> {
        (1..=n)
            .map(|i| EvalLine {
                id: format!("l{i:02}"),
                scene: "s".into(),
                speaker: "Ramza".into(),
                listener: None,
                en: format!("line {i}"),
                kind: LineKind::Archaic,
                context: TranslationContext::default(),
            })
            .collect()
    }

    fn models() -> Vec<String> {
        vec!["hy-mt3-7b".into(), "qwen3.8-27b".into(), "translategemma-12b".into()]
    }

    #[tokio::test]
    async fn run_eval_loads_each_model_once_in_sequence_and_records_timing() {
        let host = FakeHost::default();
        let progress = Arc::new(Mutex::new(Vec::new()));
        let p = progress.clone();
        let out = run_models(&host, &lines(30), &models(), move |m, done, total| {
            p.lock().unwrap().push((m.to_string(), done, total));
        })
        .await;

        assert_eq!(*host.calls.lock().unwrap(), models());
        assert_eq!(out.len(), 90);
        for m in models() {
            let mine: Vec<_> = out.iter().filter(|o| o.model_id == m).collect();
            assert_eq!(mine.len(), 30);
            assert_eq!(mine[0].line_id, "l01");
            assert_eq!(mine[29].line_id, "l30");
        }
        assert!(out.iter().all(|o| o.ms > 0 && o.error.is_none()));
        assert_eq!(out[31].vi.as_deref(), Some("qwen3.8-27b:line 2"));

        let progress = progress.lock().unwrap();
        assert_eq!(progress.len(), 3 * 31);
        assert_eq!(progress[0], ("hy-mt3-7b".to_string(), 0, 30));
        assert_eq!(progress[30], ("hy-mt3-7b".to_string(), 30, 30));
        assert_eq!(progress[31], ("qwen3.8-27b".to_string(), 0, 30));
    }

    #[tokio::test]
    async fn run_eval_records_line_failures_and_continues() {
        let host = FakeHost { fail_on: Some("line 7".into()), ..Default::default() };
        let out = run_models(&host, &lines(10), &models()[..1], |_, _, _| {}).await;

        assert_eq!(out.len(), 10);
        let failed = out.iter().find(|o| o.line_id == "l07").unwrap();
        assert_eq!(failed.vi, None);
        assert!(failed.error.as_deref().unwrap().contains("connection reset"), "{failed:?}");
        assert!(out.iter().filter(|o| o.line_id != "l07").all(|o| o.vi.is_some() && o.error.is_none()));
    }

    #[tokio::test]
    async fn run_eval_marks_every_line_of_a_missing_model_and_moves_on() {
        let host = FakeHost { missing: vec!["hy-mt3-7b".into()], ..Default::default() };
        let out = run_models(&host, &lines(5), &models()[..2], |_, _, _| {}).await;

        assert_eq!(*host.calls.lock().unwrap(), models()[..2].to_vec());
        let (hy, qwen): (Vec<_>, Vec<_>) = out.iter().partition(|o| o.model_id == "hy-mt3-7b");
        assert_eq!(hy.len(), 5);
        assert!(hy.iter().all(|o| o.vi.is_none()
            && o.error.as_deref() == Some("model not available: hy-mt3-7b has no local file or endpoint")));
        assert_eq!(qwen.len(), 5);
        assert!(qwen.iter().all(|o| o.vi.is_some()));
    }

    #[test]
    fn run_stamp_is_sortable_and_filesystem_safe() {
        let t = UNIX_EPOCH + Duration::from_millis(1_796_585_412_045);
        let (id, created) = run_stamp(t);
        assert_eq!(id, "20261206-193012-045");
        assert_eq!(created, "2026-12-06T19:30:12Z");
        assert!(is_run_id(&id));
        assert_eq!(run_stamp(UNIX_EPOCH).0, "19700101-000000-000");
        assert_eq!(run_stamp(UNIX_EPOCH + Duration::from_secs(951_782_400)).1, "2000-02-29T00:00:00Z");
        for bad in ["", "..\\settings", "2026/../x", "a1"] {
            assert!(!is_run_id(bad), "{bad}");
        }
    }
}
