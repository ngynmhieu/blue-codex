//! Blind judging and the results table. The page only ever sees labels
//! (A, B, C); the label of each model is fixed per line by `blind_order`, and
//! the mapping back to model ids happens here.

use super::fixture::{EvalLine, LineKind};
use super::run::EvalRun;
use rand_chacha::rand_core::{Rng, SeedableRng};
use rand_chacha::ChaCha8Rng;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Highest score: natural and the right tone. 0 failed or missing, 1 wrong
/// meaning, 2 understandable.
pub const MAX_SCORE: u8 = 3;

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct LineRating {
    /// Model id → 0..=3.
    pub scores: BTreeMap<String, u8>,
    pub best: Option<String>,
}

/// Line id → rating, as saved in `<run>.ratings.json`.
pub type Ratings = BTreeMap<String, LineRating>;

/// The same rating keyed by label, as the page sends and receives it.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct LabelRating {
    pub scores: BTreeMap<String, u8>,
    pub best: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct JudgeOutput {
    pub label: String,
    /// `None` when the model failed on this line.
    pub vi: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct JudgeItem {
    pub line_id: String,
    pub scene: String,
    pub kind: LineKind,
    pub speaker: String,
    pub listener: Option<String>,
    pub en: String,
    pub scene_summary: String,
    pub outputs: Vec<JudgeOutput>,
    /// The saved rating, so judging can resume where it stopped.
    pub rating: Option<LabelRating>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ModelSummary {
    pub model_id: String,
    pub avg_score: f32,
    pub wins: u32,
    pub failures: u32,
    pub avg_ms: u64,
    pub p90_ms: u64,
}

/// 64-bit FNV-1a: fixed by definition, unlike `DefaultHasher`, so a run's
/// blind order never changes between builds.
fn fnv1a(bytes: &[u8]) -> u64 {
    bytes.iter().fold(0xcbf2_9ce4_8422_2325, |h, b| (h ^ u64::from(*b)).wrapping_mul(0x0100_0000_01b3))
}

/// The order the models' outputs are shown in for one line: a shuffle seeded
/// by the run and line, so it is stable but differs from line to line.
pub fn blind_order(run_id: &str, line_id: &str, models: &[String]) -> Vec<String> {
    let seed = fnv1a(format!("{run_id}\n{line_id}").as_bytes());
    let mut rng = ChaCha8Rng::seed_from_u64(seed);
    let mut order = models.to_vec();
    for i in (1..order.len()).rev() {
        let j = (rng.next_u64() % (i as u64 + 1)) as usize;
        order.swap(i, j);
    }
    order
}

fn label(i: usize) -> String {
    char::from(b'A' + i as u8).to_string()
}

/// Label → model id for one line.
fn labels(run: &EvalRun, line_id: &str) -> BTreeMap<String, String> {
    blind_order(&run.id, line_id, &run.models).into_iter().enumerate().map(|(i, m)| (label(i), m)).collect()
}

/// Every fixture line the run translated, with its outputs in blind order.
pub fn judging(run: &EvalRun, lines: &[EvalLine], ratings: &Ratings) -> Vec<JudgeItem> {
    lines
        .iter()
        .filter(|l| run.outputs.iter().any(|o| o.line_id == l.id))
        .map(|line| {
            let by_label = labels(run, &line.id);
            let outputs = by_label
                .iter()
                .map(|(label, model)| JudgeOutput {
                    label: label.clone(),
                    vi: run
                        .outputs
                        .iter()
                        .find(|o| o.line_id == line.id && o.model_id == *model)
                        .and_then(|o| o.vi.clone()),
                })
                .collect();
            let to_label = |model: &String| by_label.iter().find(|(_, m)| *m == model).map(|(l, _)| l.clone());
            let rating = ratings.get(&line.id).map(|r| LabelRating {
                scores: r.scores.iter().filter_map(|(m, s)| Some((to_label(m)?, *s))).collect(),
                best: r.best.as_ref().and_then(to_label),
            });
            JudgeItem {
                line_id: line.id.clone(),
                scene: line.scene.clone(),
                kind: line.kind,
                speaker: line.speaker.clone(),
                listener: line.listener.clone(),
                en: line.en.clone(),
                scene_summary: line.context.scene_summary.clone(),
                outputs,
                rating,
            }
        })
        .collect()
}

/// Turns the page's label-keyed rating into model ids. Every label of the
/// line must be scored 0..=3.
pub fn rating_from_labels(run: &EvalRun, line_id: &str, given: &LabelRating) -> Result<LineRating, String> {
    if !run.outputs.iter().any(|o| o.line_id == line_id) {
        return Err(format!("line {line_id} is not in run {}", run.id));
    }
    let by_label = labels(run, line_id);
    let model = |l: &String| by_label.get(l).cloned().ok_or_else(|| format!("no output labelled {l}"));
    let mut scores = BTreeMap::new();
    for (l, s) in &given.scores {
        if *s > MAX_SCORE {
            return Err(format!("score {s} is not 0 to {MAX_SCORE}"));
        }
        scores.insert(model(l)?, *s);
    }
    if scores.len() != by_label.len() {
        return Err("every translation needs a score".to_string());
    }
    let best = given.best.as_ref().map(model).transpose()?;
    Ok(LineRating { scores, best })
}

/// Nearest-rank percentile of an ascending list.
fn nearest_rank(sorted: &[u64], pct: u64) -> u64 {
    if sorted.is_empty() {
        return 0;
    }
    let rank = (pct * sorted.len() as u64).div_ceil(100).max(1) as usize;
    sorted[rank - 1]
}

/// One row per model, best average first. The average covers judged lines
/// only, where a failed line scores 0 whatever was rated, so a half-judged
/// run is not skewed by failures on lines nobody has looked at yet.
/// `failures` counts every failed line. Timings count only lines that
/// produced a translation.
pub fn summarize(run: &EvalRun, ratings: &Ratings) -> Vec<ModelSummary> {
    let mut rows: Vec<ModelSummary> = run
        .models
        .iter()
        .map(|model| {
            let mine: Vec<_> = run.outputs.iter().filter(|o| o.model_id == *model).collect();
            let failures = mine.iter().filter(|o| o.error.is_some()).count() as u32;
            let scores: Vec<u8> = mine
                .iter()
                .filter_map(|o| {
                    let rating = ratings.get(&o.line_id)?;
                    match o.error {
                        Some(_) => Some(0),
                        None => rating.scores.get(model).copied(),
                    }
                })
                .collect();
            let avg_score = if scores.is_empty() {
                0.0
            } else {
                scores.iter().map(|s| f32::from(*s)).sum::<f32>() / scores.len() as f32
            };
            let wins = ratings.values().filter(|r| r.best.as_deref() == Some(model.as_str())).count() as u32;
            let mut ms: Vec<u64> = mine.iter().filter(|o| o.error.is_none()).map(|o| o.ms).collect();
            ms.sort_unstable();
            let avg_ms = if ms.is_empty() { 0 } else { ms.iter().sum::<u64>() / ms.len() as u64 };
            ModelSummary { model_id: model.clone(), avg_score, wins, failures, avg_ms, p90_ms: nearest_rank(&ms, 90) }
        })
        .collect();
    rows.sort_by(|a, b| b.avg_score.total_cmp(&a.avg_score));
    rows
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::eval::run::EvalOutput;
    use crate::modules::llm::TranslationContext;

    const RUN: &str = "20261206-193012-045";

    fn models() -> Vec<String> {
        vec!["hy-mt3-7b".into(), "qwen3.8-27b".into(), "translategemma-12b".into()]
    }

    fn out(line: &str, model: &str, ms: u64, error: bool) -> EvalOutput {
        EvalOutput {
            line_id: line.into(),
            model_id: model.into(),
            vi: (!error).then(|| format!("{model} {line}")),
            error: error.then(|| "boom".to_string()),
            ms,
        }
    }

    fn rating(scores: &[(&str, u8)], best: Option<&str>) -> LineRating {
        LineRating {
            scores: scores.iter().map(|(m, s)| (m.to_string(), *s)).collect(),
            best: best.map(str::to_string),
        }
    }

    #[test]
    fn blind_order_is_a_stable_permutation() {
        let models = models();
        let first = blind_order(RUN, "arc-01", &models);
        assert_eq!(first, blind_order(RUN, "arc-01", &models));

        let mut sorted = first.clone();
        sorted.sort();
        assert_eq!(sorted, models);

        let orders: Vec<_> = (1..=30).map(|i| blind_order(RUN, &format!("l{i:02}"), &models)).collect();
        for m in &models {
            assert!(orders.iter().any(|o| o[0] == *m), "{m} is never first");
            assert!(!orders.iter().all(|o| o[0] == *m), "{m} is always first");
        }
        assert_ne!(orders, (1..=30).map(|i| blind_order("20261207-080000-000", &format!("l{i:02}"), &models)).collect::<Vec<_>>());
        // FNV-1a is fixed, so the order of a saved run never changes.
        assert_eq!(fnv1a(b"a"), 0xaf63_dc4c_8601_ec8c);
    }

    #[test]
    fn summarize_scores_failures_as_zero_and_counts_wins_and_p90() {
        let [a, b, c] = ["hy-mt3-7b", "qwen3.8-27b", "translategemma-12b"];
        let mut outputs = Vec::new();
        for (i, line) in ["l1", "l2", "l3", "l4"].iter().enumerate() {
            outputs.push(out(line, a, 100 * (i as u64 + 1), false));
            outputs.push(out(line, b, [1000, 50, 60, 70][i], i == 0));
            outputs.push(out(line, c, 0, true));
        }
        // Not judged yet: a's success and b's and c's failures all stay out of the averages.
        outputs.extend([out("l5", a, 500, false), out("l5", b, 900, true), out("l5", c, 0, true)]);
        let run = EvalRun { id: RUN.into(), created: "2026-12-06T19:30:12Z".into(), models: vec![c.into(), b.into(), a.into()], outputs };
        let ratings: Ratings = [
            ("l1", rating(&[(a, 3), (b, 2), (c, 0)], Some(a))),
            ("l2", rating(&[(a, 3), (b, 1), (c, 0)], Some(a))),
            ("l3", rating(&[(a, 2), (b, 2), (c, 0)], Some(b))),
            ("l4", rating(&[(a, 2), (b, 3), (c, 0)], None)),
        ]
        .into_iter()
        .map(|(l, r)| (l.to_string(), r))
        .collect();

        let got = summarize(&run, &ratings);
        let row = |model: &str, avg_score, wins, failures, avg_ms, p90_ms| ModelSummary {
            model_id: model.into(),
            avg_score,
            wins,
            failures,
            avg_ms,
            p90_ms,
        };
        assert_eq!(
            got,
            vec![
                row(a, 2.5, 2, 0, 300, 500),
                row(b, 1.5, 1, 2, 60, 70),
                row(c, 0.0, 0, 5, 0, 0),
            ]
        );
    }

    #[test]
    fn p90_is_nearest_rank() {
        let ten: Vec<u64> = (1..=10).collect();
        assert_eq!(nearest_rank(&ten, 90), 9);
        let eleven: Vec<u64> = (1..=11).collect();
        assert_eq!(nearest_rank(&eleven, 90), 10);
        assert_eq!(nearest_rank(&[7], 90), 7);
        assert_eq!(nearest_rank(&[], 90), 0);
    }

    fn line(id: &str) -> EvalLine {
        EvalLine {
            id: id.into(),
            scene: "c1-eagrose".into(),
            speaker: "Ramza".into(),
            listener: Some("Zalbaag".into()),
            en: format!("en {id}"),
            kind: LineKind::Address,
            context: TranslationContext { scene_summary: "A homecoming.".into(), ..Default::default() },
        }
    }

    #[test]
    fn judging_labels_outputs_in_blind_order_and_maps_ratings_back() {
        let models = models();
        // Translations that do not name their model, so a leak would show.
        let vi_of = |m: &str| (m != "translategemma-12b").then(|| format!("bản dịch {}", models.iter().position(|x| x == m).unwrap()));
        let outputs = models
            .iter()
            .map(|m| EvalOutput { vi: vi_of(m), error: vi_of(m).is_none().then(|| format!("model not available: {m}")), ..out("l1", m, 10, false) })
            .collect();
        let run = EvalRun { id: RUN.into(), created: String::new(), models: models.clone(), outputs };
        let order = blind_order(RUN, "l1", &models);

        let items = judging(&run, &[line("l1"), line("not-run")], &Ratings::new());
        assert_eq!(items.len(), 1);
        let item = &items[0];
        assert_eq!((item.en.as_str(), item.scene_summary.as_str()), ("en l1", "A homecoming."));
        assert_eq!(item.outputs.iter().map(|o| o.label.as_str()).collect::<Vec<_>>(), ["A", "B", "C"]);
        for (o, m) in item.outputs.iter().zip(&order) {
            assert_eq!(o.vi, vi_of(m));
        }
        let json = serde_json::to_string(&items).unwrap();
        for m in &models {
            assert!(!json.contains(m.as_str()), "model id {m} leaked to the page");
        }

        let given = LabelRating {
            scores: [("A", 3), ("B", 1), ("C", 0)].into_iter().map(|(l, s)| (l.to_string(), s)).collect(),
            best: Some("A".into()),
        };
        let saved = rating_from_labels(&run, "l1", &given).unwrap();
        assert_eq!(saved.scores[&order[0]], 3);
        assert_eq!(saved.scores[&order[1]], 1);
        assert_eq!(saved.scores[&order[2]], 0);
        assert_eq!(saved.best.as_deref(), Some(order[0].as_str()));

        let ratings: Ratings = [("l1".to_string(), saved)].into_iter().collect();
        assert_eq!(judging(&run, &[line("l1")], &ratings)[0].rating, Some(given.clone()));

        let mut partial = given.clone();
        partial.scores.remove("C");
        assert!(rating_from_labels(&run, "l1", &partial).is_err());
        let mut too_high = given.clone();
        too_high.scores.insert("B".into(), 4);
        assert!(rating_from_labels(&run, "l1", &too_high).is_err());
        let mut bad_best = given;
        bad_best.best = Some("D".into());
        assert!(rating_from_labels(&run, "l1", &bad_best).is_err());
        assert!(rating_from_labels(&run, "l9", &LabelRating::default()).is_err());
    }
}
