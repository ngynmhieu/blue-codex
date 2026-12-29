//! Finds a bubble's text in the script. Every search covers the whole script
//! (ADR-0027). The answer is one place, "not sure" with the candidates, or
//! nothing; it is never a guess.

use super::key::{key, speaker_key};
use super::script::Script;
use super::translations::HeroName;
use std::ops::Range;

/// How many lines after the last match still count as "just after it".
const NEAR_LINES: usize = 5;
/// Shorter keys must equal whole sentences: "no" is inside too many words.
pub(super) const SHORT_KEY: usize = 12;

/// The first letters of a sentence say which one it is from this many on, when only
/// one or two sentences come into question.
const SCRAP: usize = 8;

/// Names of places and menu words are short and much alike, so narration under this many
/// letters may have fewer wrong ones.
const LOOSE_KEY: usize = 24;

/// The game may word a line a little differently than the script. From this many letters on,
/// a line of the known speaker may have one letter in `REWORDED_SHARE` different, when every
/// other place is at least `REWORDED_LEAD` letters worse.
const REWORDED_KEY: usize = 30;
const REWORDED_SHARE: usize = 6;
const REWORDED_LEAD: usize = 6;

/// How many letters may differ, for a key of this length.
pub(super) fn allowed(len: usize) -> usize {
    match len {
        0..6 => 0,
        6..SHORT_KEY => 1,
        _ => len / 10,
    }
}

/// What was read from one speech bubble.
pub struct Bubble<'a> {
    pub text: &'a str,
    pub speaker: Option<&'a str>,
    /// `Match::line` of the last bubble that was found.
    pub last_line: Option<usize>,
}

/// A place in the script: neighbouring sentences of one line.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Match {
    /// Index into `Script::lines`.
    pub line: usize,
    pub sentences: Range<usize>,
    /// Letters that had to change to make the text fit.
    pub differences: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Answer {
    Found(Match),
    Unsure(Vec<Match>),
    NotFound,
}

/// One script line, ready to search: its letters, and where each sentence
/// starts in them (with the end as the last entry).
struct Row {
    speaker: String,
    /// Narration: see `Line::plain`.
    plain: bool,
    letters: Vec<char>,
    starts: Vec<usize>,
}

/// A stretch of a row's letters that fits the bubble's text.
struct Place {
    letters: Range<usize>,
    differences: usize,
}

pub struct Finder {
    rows: Vec<Row>,
}

impl Finder {
    pub fn new(script: &Script) -> Finder {
        Finder::with_hero(script, None)
    }

    /// Searches the script as the game shows it when the player has renamed
    /// the hero.
    pub fn with_hero(script: &Script, hero: Option<&HeroName>) -> Finder {
        let shown = |text: &str| hero.map_or_else(|| text.to_string(), |h| h.apply(text));
        let rows = script.lines.iter().map(|line| {
            let mut letters = Vec::new();
            let mut starts = vec![0];
            for s in &line.sentences {
                letters.extend(key(&shown(&s.en)).chars());
                starts.push(letters.len());
            }
            Row { speaker: speaker_key(&shown(&line.speaker)), plain: line.plain, letters, starts }
        });
        Finder { rows: rows.collect() }
    }

    pub fn find(&self, bubble: &Bubble) -> Answer {
        let text: Vec<char> = key(bubble.text).chars().collect();
        if text.is_empty() {
            return Answer::NotFound;
        }
        let name = bubble.speaker.and_then(|name| self.speaker(name));
        let mut candidates = self.exact(&text);
        if candidates.is_empty() {
            candidates = self.close(&text);
        } else if let Some(name) = name {
            let doubts = self.speaker_doubts(&text, name, &candidates);
            if !doubts.is_empty() {
                candidates.extend(doubts);
                candidates.sort_by_key(|m| (m.line, m.sentences.start));
                return Answer::Unsure(candidates);
            }
        }
        if candidates.is_empty()
            && let Some(name) = name
            && let Some(reworded) = self.reworded(&text, name)
        {
            return Answer::Found(reworded);
        }
        self.choose(candidates, name, bubble.last_line)
    }

    /// The one line of this speaker that the text is, with a few words changed: "The soup
    /// boiled" where the script has "The soup has gone and boiled".
    fn reworded(&self, text: &[char], name: &str) -> Option<Match> {
        if text.len() < REWORDED_KEY {
            return None;
        }
        let limit = text.len() / REWORDED_SHARE;
        let rows = self.rows.iter().enumerate();
        let mut found: Vec<Match> = rows
            .flat_map(|(line, row)| row.matches(line, close_places(&row.letters, text, limit + REWORDED_LEAD)))
            .collect();
        found.sort_by_key(|m| m.differences);
        let best = found.first()?;
        let alone = found.get(1).is_none_or(|next| next.differences >= best.differences + REWORDED_LEAD);
        (best.differences <= limit && alone && self.rows[best.line].speaker == name).then(|| found.remove(0))
    }

    /// The narration that this text is, or is a part of: every place with the same
    /// words. One letter in five may be wrong (fewer in short text): there is little
    /// narration to mix up, and the caller waits until several reads agree. Nothing when
    /// two places with different words fit about as well, or dialogue fits better (for a
    /// piece of a sentence: as well).
    pub fn find_plain(&self, text: &str) -> Vec<Match> {
        let text: Vec<char> = key(text).chars().collect();
        if text.len() < SHORT_KEY {
            return vec![];
        }
        let limit = if text.len() < LOOSE_KEY { text.len() / 10 + 1 } else { text.len() / 5 };
        let rows = self.rows.iter().enumerate().filter(|(_, row)| row.plain);
        let mut found: Vec<Match> = rows.flat_map(|(line, row)| row.matches(line, close_places(&row.letters, &text, limit + 1))).collect();
        let best = found.iter().map(|m| m.differences).min().filter(|best| *best <= limit);
        let Some(best) = best else { return vec![] };
        found.retain(|m| m.differences <= best + 1);
        let words = |m: &Match| {
            let row = &self.rows[m.line];
            &row.letters[row.starts[m.sentences.start]..row.starts[m.sentences.end]]
        };
        let same = found.iter().all(|m| words(m) == words(&found[0]));
        // A piece of narration may be a whole line of dialogue: then as good a fit is enough.
        let whole = words(&found[0]).len().abs_diff(text.len()) <= best;
        let enough = if whole { best.checked_sub(1) } else { Some(best) };
        let mut dialogue = self.rows.iter().filter(|row| !row.plain);
        if enough.is_some_and(|limit| dialogue.any(|row| !close_places(&row.letters, &text, limit).is_empty())) {
            return vec![];
        }
        if same { found } else { vec![] }
    }

    /// The text is how this sentence begins, letter for letter. False for a sentence
    /// that is not there.
    pub fn begins(&self, line: usize, sentence: usize, text: &str) -> bool {
        let text: Vec<char> = key(text).chars().collect();
        let row = &self.rows[line];
        text.len() >= SCRAP && sentence + 1 < row.starts.len() && row.letters[row.starts[sentence]..row.starts[sentence + 1]].starts_with(&text)
    }

    /// The script's speaker with this name. OCR sometimes loses the big first
    /// letter, so a name also fits the one speaker it is the rest of.
    fn speaker(&self, name: &str) -> Option<&str> {
        let name = speaker_key(name);
        let speakers = || self.rows.iter().map(|r| r.speaker.as_str());
        if let Some(same) = speakers().find(|s| *s == name) {
            return Some(same);
        }
        let mut longer = speakers().filter(|s| s.chars().skip(1).eq(name.chars()));
        let first = longer.next()?;
        longer.all(|s| s == first).then_some(first)
    }

    /// Places with exactly this text; whole sentences win over parts.
    fn exact(&self, text: &[char]) -> Vec<Match> {
        let mut whole = Vec::new();
        let mut parts = Vec::new();
        for (line, row) in self.rows.iter().enumerate() {
            let places = row.letters.windows(text.len()).enumerate().filter(|(_, w)| *w == text);
            let (mut w, mut p) = (Vec::new(), Vec::new());
            for (at, _) in places {
                let place = Place { letters: at..at + text.len(), differences: 0 };
                if row.is_whole(&place.letters) { w.push(place) } else { p.push(place) }
            }
            whole.extend(row.matches(line, w));
            parts.extend(row.matches(line, p));
        }
        if !whole.is_empty() {
            whole
        } else if text.len() >= SHORT_KEY {
            parts
        } else {
            vec![]
        }
    }

    /// The places that fit best with a few letters changed, and any that fit
    /// only one letter worse: those could be what the game really shows.
    fn close(&self, text: &[char]) -> Vec<Match> {
        let allowed = allowed(text.len());
        if allowed == 0 {
            return vec![];
        }
        let mut found = Vec::new();
        for (line, row) in self.rows.iter().enumerate() {
            let places = if text.len() < SHORT_KEY {
                row.close_sentences(text, allowed + 1)
            } else {
                close_places(&row.letters, text, allowed + 1)
            };
            found.extend(row.matches(line, places));
        }
        let Some(best) = found.iter().map(|m| m.differences).min().filter(|b| *b <= allowed) else { return vec![] };
        found.retain(|m| m.differences <= best + 1);
        found
    }

    /// The text is exactly a line of someone else. If the known speaker has a
    /// sentence that starts like it, or is one letter away, the bubble may be
    /// theirs, cut short or misread: "What" from "What do you want?".
    fn speaker_doubts(&self, text: &[char], name: &str, exact: &[Match]) -> Vec<Match> {
        if exact.iter().any(|m| self.rows[m.line].speaker == name) {
            return vec![];
        }
        let limit = allowed(text.len()).min(1);
        let mut doubts = Vec::new();
        for (line, row) in self.rows.iter().enumerate().filter(|(_, r)| r.speaker == name) {
            let mut places: Vec<Place> = row.starts.iter()
                .filter(|&&at| row.letters[at..].starts_with(text))
                .map(|&at| Place { letters: at..at + text.len(), differences: 0 })
                .collect();
            if text.len() < SHORT_KEY {
                places.extend(row.close_sentences(text, limit));
            } else {
                places.extend(close_places(&row.letters, text, limit));
            }
            doubts.extend(row.matches(line, places));
        }
        doubts
    }

    /// The speaker, then nearness to the last match, choose between several
    /// candidates. Neither ever rejects the only one, and neither may pick a
    /// place that fits worse than one it threw away.
    fn choose(&self, mut candidates: Vec<Match>, name: Option<&str>, last_line: Option<usize>) -> Answer {
        let all = candidates.clone();
        if candidates.len() > 1
            && let Some(name) = name
            && candidates.iter().any(|m| self.rows[m.line].speaker == name)
        {
            candidates.retain(|m| self.rows[m.line].speaker == name);
        }
        if candidates.len() > 1
            && let Some(last) = last_line
        {
            let near = |m: &Match| (last..=last + NEAR_LINES).contains(&m.line);
            if candidates.iter().any(near) {
                candidates.retain(near);
            }
        }
        match candidates.len() {
            0 => Answer::NotFound,
            1 if all.iter().any(|m| m.differences < candidates[0].differences) => Answer::Unsure(all),
            1 => Answer::Found(candidates.remove(0)),
            _ => Answer::Unsure(candidates),
        }
    }
}

impl Row {
    fn is_whole(&self, letters: &Range<usize>) -> bool {
        self.starts.contains(&letters.start) && self.starts.contains(&letters.end)
    }

    /// Runs of whole sentences within `limit` differences of the text.
    fn close_sentences(&self, text: &[char], limit: usize) -> Vec<Place> {
        let mut places = Vec::new();
        for (i, &start) in self.starts.iter().enumerate() {
            for &end in &self.starts[i + 1..] {
                if (end - start).abs_diff(text.len()) <= limit {
                    let differences = distance(&self.letters[start..end], text);
                    if differences <= limit {
                        places.push(Place { letters: start..end, differences });
                    }
                }
            }
        }
        places
    }

    /// Turns places into matches. Places that share a sentence are the same
    /// spot seen twice, so only the best fitting one stays.
    fn matches(&self, line: usize, mut places: Vec<Place>) -> Vec<Match> {
        places.sort_by_key(|p| (p.differences, !self.is_whole(&p.letters), self.sentences(&p.letters).len()));
        let mut kept: Vec<Match> = Vec::new();
        for p in places {
            let s = self.sentences(&p.letters);
            if kept.iter().all(|k| s.end <= k.sentences.start || k.sentences.end <= s.start) {
                kept.push(Match { line, sentences: s, differences: p.differences });
            }
        }
        kept
    }

    /// The sentences a stretch of letters covers: those it shares at least
    /// half of the shorter side with, or else the one it shares most with.
    fn sentences(&self, letters: &Range<usize>) -> Range<usize> {
        let shared = |i: usize| self.starts[i + 1].min(letters.end).saturating_sub(self.starts[i].max(letters.start));
        let count = self.starts.len() - 1;
        let covered = |i: &usize| shared(*i) > 0 && shared(*i) * 2 >= (self.starts[i + 1] - self.starts[*i]).min(letters.len());
        let first = (0..count).find(covered);
        let last = (0..count).rfind(covered);
        match (first, last) {
            (Some(a), Some(b)) => a..b + 1,
            _ => {
                let most = (0..count).max_by_key(|i| shared(*i)).unwrap_or(0);
                most..most + 1
            }
        }
    }
}

/// Edit distance between two whole texts.
pub(super) fn distance(a: &[char], b: &[char]) -> usize {
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, ca) in a.iter().enumerate() {
        let mut diagonal = row[0];
        row[0] = i + 1;
        for (j, cb) in b.iter().enumerate() {
            let changed = diagonal + usize::from(ca != cb);
            diagonal = row[j + 1];
            row[j + 1] = changed.min(diagonal + 1).min(row[j] + 1);
        }
    }
    row[b.len()]
}

/// Every stretch of `letters` within `limit` differences of `text` (Sellers'
/// algorithm: edit distance where the match may start anywhere). Each cell
/// holds the differences so far and where that stretch started. Cells after
/// `last` are over the limit and stay so until the one before them is not, so
/// they are skipped; this is what keeps long texts fast.
fn close_places(letters: &[char], text: &[char], limit: usize) -> Vec<Place> {
    let mut places = Vec::new();
    let mut row: Vec<(usize, usize)> = (0..=text.len()).map(|d| (d, 0)).collect();
    let mut last = limit.min(text.len());
    for (at, c) in letters.iter().enumerate() {
        let mut diagonal = row[0];
        row[0] = (0, at + 1);
        let end = (last + 1).min(text.len());
        for (j, t) in text[..end].iter().enumerate() {
            let changed = (diagonal.0 + usize::from(c != t), diagonal.1);
            diagonal = row[j + 1];
            let skipped = (diagonal.0 + 1, diagonal.1);
            let added = (row[j].0 + 1, row[j].1);
            row[j + 1] = [skipped, added].into_iter().fold(changed, |best, x| if x.0 < best.0 { x } else { best });
        }
        last = end;
        while row[last].0 > limit {
            last -= 1; // stops at row[0], which is always 0
        }
        if last == text.len() {
            let (differences, start) = row[last];
            places.push(Place { letters: start..at + 1, differences });
        } else {
            row[last + 1] = (limit + 1, at + 1);
        }
    }
    places
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::play::script::tests::script_of;

    fn finder() -> Finder {
        Finder::new(&script_of(&[
            ("Guard", &["Halt!", "Who goes there?", "Speak, or I shall ring the bell."]),
            ("Cook", &["The soup is ready.", "I will now open the kitchen door."]),
            ("Cook", &["What?"]),
            ("Guard", &["What?", "I will not open the kitchen door."]),
            ("Cook", &["The bread is burnt."]),
            ("Cook", &["What?"]),
        ]))
    }

    fn find(text: &str, speaker: Option<&str>, last_line: Option<usize>) -> Answer {
        finder().find(&Bubble { text, speaker, last_line })
    }

    fn found(line: usize, sentences: Range<usize>, differences: usize) -> Answer {
        Answer::Found(Match { line, sentences, differences })
    }

    /// The lines of an `Unsure` answer.
    fn unsure(a: Answer) -> Vec<usize> {
        match a {
            Answer::Unsure(m) => m.iter().map(|m| m.line).collect(),
            other => panic!("expected Unsure, got {other:?}"),
        }
    }

    #[test]
    fn one_sentence_of_a_long_line() {
        assert_eq!(find("Who goes there?", None, None), found(0, 1..2, 0));
    }

    #[test]
    fn two_neighbouring_sentences() {
        assert_eq!(find("Halt! Who goes there?", None, None), found(0, 0..2, 0));
    }

    #[test]
    fn ocr_slips() {
        assert_eq!(find("Speak,or I shaII rinq the bcll,", None, None), found(0, 2..3, 2));
        assert_eq!(find("HaIt!", None, None), found(0, 0..1, 0));
    }

    #[test]
    fn a_line_the_game_words_differently() {
        let f = Finder::new(&script_of(&[
            ("Cook", &["What is this...", "A little mouse, is it?", "My day has gone and changed for the good!", "Come here!"]),
            ("Maid", &["The spoons are in the upper drawer, behind the old plates."]),
            ("Maid", &["The spoons are in the lower drawer, beside the old plates."]),
        ]));
        let find = |text, speaker| f.find(&Bubble { text, speaker, last_line: None });
        let text = "What is this... A little mouse, is it? My day has changed for the good!";
        assert_eq!(find(text, Some("Cook")), found(0, 0..3, 7));
        // Only for the speaker who says it.
        assert_eq!(find(text, Some("Maid")), Answer::NotFound);
        assert_eq!(find(text, None), Answer::NotFound);
        // Two places fit about as well.
        assert_eq!(find("The spoons are in the other drawer, near the old plates.", Some("Maid")), Answer::NotFound);
    }

    #[test]
    fn part_of_a_sentence() {
        assert_eq!(find("Speak, or I shall ri", None, None), found(0, 2..3, 0));
    }

    #[test]
    fn middle_of_a_sentence() {
        assert_eq!(find("shall ring the bell.", None, None), found(0, 2..3, 0));
    }

    #[test]
    fn speaker_decides() {
        assert_eq!(find("What?", Some("Guard"), None), found(3, 0..1, 0));
    }

    #[test]
    fn nearness_decides() {
        assert_eq!(find("What?", Some("Cook"), Some(4)), found(5, 0..1, 0));
    }

    #[test]
    fn unsure_without_help() {
        assert_eq!(unsure(find("What?", None, None)), [2, 3, 5]);
    }

    #[test]
    fn far_last_line_does_not_help() {
        assert_eq!(unsure(find("What?", Some("Cook"), Some(0))), [2, 5]);
    }

    #[test]
    fn one_slip_apart_is_unsure() {
        assert_eq!(unsure(find("I will nox open the kitchen door.", None, None)), [1, 3]);
    }

    #[test]
    fn a_hint_never_picks_a_worse_fit() {
        assert_eq!(unsure(find("I will now qpen the kitchen door.", None, Some(2))), [1, 3]);
        assert_eq!(unsure(find("I will now qpen the kitchen door.", Some("Guard"), None)), [1, 3]);
    }

    #[test]
    fn a_misread_word_does_not_become_another_speakers_line() {
        assert_eq!(unsure(find("I will now open the kitchen door.", Some("Guard"), None)), [1, 3]);
        assert_eq!(find("I will now open the kitchen door.", Some("Cook"), None), found(1, 1..2, 0));
    }

    #[test]
    fn an_early_press_does_not_show_another_speakers_line() {
        let f = Finder::new(&script_of(&[("Cook", &["What?"]), ("Guard", &["What do you want?"]), ("Maid", &["Somewhat late."])]));
        let find = |speaker| f.find(&Bubble { text: "What", speaker: Some(speaker), last_line: None });
        assert_eq!(unsure(find("Guard")), [0, 1]);
        assert_eq!(find("Cook"), found(0, 0..1, 0));
        assert_eq!(find("Maid"), found(0, 0..1, 0));
    }

    #[test]
    fn a_name_without_its_first_letter_still_decides() {
        assert_eq!(find("What?", Some("uard"), None), found(3, 0..1, 0));
        // It fits two speakers, so it is nobody's.
        let f = Finder::new(&script_of(&[("Mary", &["What?"]), ("Gary", &["Who?"]), ("Cary", &["What?"])]));
        assert_eq!(unsure(f.find(&Bubble { text: "What?", speaker: Some("ary"), last_line: None })), [0, 2]);
    }

    #[test]
    fn wrong_speaker_never_blocks() {
        assert_eq!(find("The soup is ready.", Some("Guard"), None), found(1, 0..1, 0));
    }

    #[test]
    fn short_words_are_not_searched_inside() {
        assert_eq!(find("ring", None, None), Answer::NotFound);
    }

    #[test]
    fn nothing_to_read() {
        assert_eq!(find("...", None, None), Answer::NotFound);
        assert_eq!(find("", None, None), Answer::NotFound);
    }

    #[test]
    fn not_in_the_script() {
        assert_eq!(find("Press the button to continue the lesson.", None, None), Answer::NotFound);
    }
}
