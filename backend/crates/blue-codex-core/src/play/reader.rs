//! Follows the speech bubbles from picture to picture, decides when a text is
//! finished, and says what to show. It has no clock of its own: every step is
//! told the time.

use super::bubbles::SeenBubble;
use super::find::{Answer, Bubble, Finder, SHORT_KEY, allowed, distance};
use super::key::{key, speaker_key};
use super::narration::{Narration, Told};
use super::script::Script;
use super::translations::{HeroName, Subtitle, Translations, subtitle};
use crate::ocr::Area;
use serde::Serialize;
use std::collections::BTreeMap;
use std::time::Duration;

/// How long the reader keeps trying before it marks a finished line.
const MARK_AFTER: Duration = Duration::from_secs(1);
/// How long a subtitle or mark may stay after its English was last seen, when no
/// other line is ready.
const KEEP_UNSEEN: Duration = Duration::from_secs(1);
/// Reads in a row without a bubble before it counts as closed.
const MISSES_TO_CLOSE: usize = 2;
/// OCR loses at most this many letters at the start of a name, and leaves at least as many.
const NAME_CUT: usize = 3;
/// Unknown lines in a row before the script itself is in doubt.
const WRONG_SCRIPT_AFTER: usize = 8;

/// What to show right now.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct View {
    /// In the order the bubbles opened.
    pub subtitles: Vec<Shown>,
    pub marks: Vec<Mark>,
    /// Many finished lines in a row were not in the script.
    pub wrong_script: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Shown {
    pub bubble: u64,
    pub speaker: String,
    pub text: String,
    /// Where the English stands, so the subtitle can keep off it.
    pub area: Area,
    /// Another bubble with a subtitle opened after this one.
    pub older: bool,
}

/// A finished line with no subtitle.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Mark {
    pub bubble: u64,
    pub area: Area,
    pub reason: Reason,
    /// The sentences it may be; empty when it is not in the script.
    pub ids: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Reason {
    NotFound,
    Unsure,
    NotTranslated,
}

/// A text on the screen and what became of it, for the list beside the game.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Heard {
    pub bubble: u64,
    /// The speaker as the subtitle names them, when they are known; else as it was read.
    pub speaker: Option<String>,
    /// The English as it was read.
    pub text: String,
    pub vi: Option<String>,
    pub state: HeardState,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum HeardState {
    /// Still being typed, or not read often enough.
    Reading,
    Found,
    NotFound,
    Unsure,
    NotTranslated,
    /// Finished, but neither dialogue nor narration: a menu, a button.
    OffPaper,
}

/// A bubble being followed.
struct Open {
    number: u64,
    seen: SeenBubble,
    key: Vec<char>,
    /// Reads in a row with this text.
    equal: usize,
    /// When this text was first finished.
    settled: Option<Duration>,
    /// The key, the speaker and `on_paper` of the last search, so a still
    /// picture costs nothing.
    searched: Option<(Vec<char>, Option<String>, bool)>,
    subtitle: Option<Vietnamese>,
    problem: Option<(Reason, Vec<String>)>,
    /// Already counted as an unknown line.
    counted: bool,
    /// When it was last seen.
    read: Duration,
    misses: usize,
    /// The first of those misses.
    missed: Option<Duration>,
    /// What stood in its place at the last miss.
    other: Option<SeenBubble>,
}

struct Vietnamese {
    speaker: String,
    text: String,
    since: Duration,
    /// When its English was last on the screen.
    fits: Duration,
    /// The letters from its first sentence to the end of its script line: what
    /// may still be typed after it. Empty when the place is not certain.
    line: Vec<char>,
}

/// A subtitle whose bubble has closed.
struct Leaving {
    shown: Shown,
    closed: Duration,
    fits: Duration,
}

pub struct Reader {
    script: Script,
    translations: Translations,
    finder: Finder,
    hero: Option<HeroName>,
    /// Every speaker once: the name to compare, and as the game shows it.
    names: BTreeMap<String, String>,
    open: Vec<Open>,
    narration: Narration,
    leaving: Vec<Leaving>,
    next_number: u64,
    last_line: Option<usize>,
    /// The last line of narration that was believed.
    told_line: Option<usize>,
    unknown_in_a_row: usize,
}

impl Reader {
    pub fn new(script: Script, translations: Translations, hero: Option<HeroName>) -> Reader {
        let finder = Finder::with_hero(&script, hero.as_ref());
        let names = script.lines.iter().map(|line| {
            let name = line.speaker.split('(').next().unwrap_or_default().trim();
            let name = hero.as_ref().map_or_else(|| name.to_string(), |h| h.apply(name));
            (speaker_key(&name), name)
        });
        Reader {
            names: names.collect(),
            script,
            translations,
            finder,
            hero,
            open: vec![],
            narration: Narration::default(),
            leaving: vec![],
            next_number: 1,
            last_line: None,
            told_line: None,
            unknown_in_a_row: 0,
        }
    }

    /// One read of the picture. `now` is the time since the reading began.
    pub fn step(&mut self, now: Duration, seen: Vec<SeenBubble>) -> View {
        let number = || {
            self.next_number += 1;
            self.next_number - 1
        };
        let dialogue = self.narration.step(now, seen, &self.finder, self.last_line, number);
        // Only when it is new: it may stand there while the dialogue goes on.
        if let Some(place) = self.narration.told.iter().filter(|t| t.since == Some(now)).filter_map(Told::place).next_back() {
            // The same line again, after a flash, is no news.
            if self.told_line != Some(place.line) {
                (self.last_line, self.told_line) = (Some(place.line), Some(place.line));
            }
            self.unknown_in_a_row = 0;
        }
        self.follow(now, dialogue);
        for n in 0..self.open.len() {
            self.look_up(now, n);
        }
        // Narration that is gone makes room for the next line of dialogue.
        let ready = self.open.iter().filter_map(|o| o.subtitle.as_ref()).map(|s| s.since).max();
        self.narration.told.retain(|t| ready.is_none_or(|since| since <= t.read));
        self.view(now)
    }

    /// The texts on the screen after the last step. Short or unfinished text that is not on
    /// paper is left out: menus are full of it.
    pub fn heard(&self) -> Vec<Heard> {
        let worth = |o: &&Open| o.seen.on_paper || o.subtitle.is_some() || (o.settled.is_some() && o.key.len() >= SHORT_KEY);
        let told = self.narration.told.iter().map(|t| self.heard_told(t));
        self.open.iter().filter(worth).map(|o| self.heard_from(o)).chain(told).collect()
    }

    fn heard_told(&self, told: &Told) -> Heard {
        let (vi, state) = match self.vietnamese_of(told) {
            Some(Subtitle::Show { vi, .. }) => (Some(vi), HeardState::Found),
            Some(_) => (None, HeardState::NotTranslated),
            None => (None, HeardState::Reading),
        };
        Heard { bubble: told.number, speaker: None, text: told.text.clone(), vi, state }
    }

    fn vietnamese_of(&self, told: &Told) -> Option<Subtitle> {
        let answer = Answer::Found(told.place()?);
        Some(subtitle(&self.script, &self.translations, &answer, self.hero.as_ref()))
    }

    fn shown_told(&self, told: &Told) -> Option<Shown> {
        let Some(Subtitle::Show { speaker, vi }) = self.vietnamese_of(told) else { return None };
        Some(Shown { bubble: told.number, speaker, text: vi, area: told.area, older: false })
    }

    fn heard_from(&self, open: &Open) -> Heard {
        let found = open.subtitle.as_ref().map(|s| s.speaker.clone()).filter(|name| !name.is_empty());
        let read = || open.seen.speaker.as_ref().map(|read| self.translations.speaker(&self.full_name(read)).to_string());
        Heard { speaker: found.or_else(read), ..open.heard() }
    }

    /// The game draws a name's big first letter over the bubble's edge, and OCR loses it
    /// ("wordsman"). Such a name becomes the one speaker's it can be the rest of.
    fn full_name(&self, read: &str) -> String {
        let cut = speaker_key(read);
        if let Some(name) = self.names.get(&cut) {
            return name.clone();
        }
        let whole = |name: &&String| name.ends_with(&cut) && name.chars().count() <= cut.chars().count() + NAME_CUT;
        let mut fits = self.names.keys().filter(whole);
        match (fits.next(), fits.next()) {
            (Some(one), None) if cut.chars().count() >= NAME_CUT => self.names[one].clone(),
            _ => read.to_string(),
        }
    }

    /// Matches what was seen to the open bubbles, and opens and closes them.
    fn follow(&mut self, now: Duration, seen: Vec<SeenBubble>) {
        // Dots and marks alone are nothing to translate.
        let mut seen: Vec<SeenBubble> = seen.into_iter().filter(|s| !key(&s.text).is_empty()).collect();
        let mut waiting: Vec<Open> = std::mem::take(&mut self.open);
        // First bubbles that stayed, then bubbles that moved.
        for moved in [false, true] {
            let mut rest = Vec::new();
            for s in seen {
                let fits = |o: &Open| if moved { o.moved_to(&s) } else { overlap(o.seen.area, s.area) && (o.goes_on_as(&s) || o.is_cut_to(&s)) };
                match waiting.iter().position(fits) {
                    Some(n) => {
                        let mut open = waiting.remove(n);
                        open.read_again(now, s);
                        self.open.push(open);
                    }
                    None => rest.push(s),
                }
            }
            seen = rest;
        }
        for mut open in waiting {
            open.misses += 1;
            open.missed.get_or_insert(now);
            let other = seen.iter().position(|s| overlap(open.seen.area, s.area)).map(|n| seen.remove(n));
            if open.misses < MISSES_TO_CLOSE {
                open.other = other;
                self.open.push(open);
                continue;
            }
            if let Some(other) = other {
                // The new text may have been there at the last read already.
                let next = match open.other.take().map(|before| self.new_bubble(now, before)) {
                    Some(mut next) if next.goes_on_as(&other) => {
                        next.read_again(now, other);
                        next
                    }
                    _ => self.new_bubble(now, other),
                };
                self.open.push(next);
            }
            self.close(now, open);
        }
        for s in seen {
            let next = self.new_bubble(now, s);
            self.open.push(next);
        }
        self.open.sort_by_key(|o| o.number);
    }

    fn new_bubble(&mut self, now: Duration, seen: SeenBubble) -> Open {
        self.next_number += 1;
        Open {
            number: self.next_number - 1,
            key: key(&seen.text).chars().collect(),
            seen,
            equal: 1,
            settled: None,
            searched: None,
            subtitle: None,
            problem: None,
            counted: false,
            read: now,
            misses: 0,
            missed: None,
            other: None,
        }
    }

    /// Searches for a finished text, unless the same search was just done.
    fn look_up(&mut self, now: Duration, n: usize) {
        let open = &mut self.open[n];
        let needed = if open.key.len() < SHORT_KEY { 3 } else { 2 };
        if open.equal < needed || open.misses > 0 {
            return;
        }
        let first = open.settled.is_none();
        let settled = *open.settled.get_or_insert(now);
        let search = (open.key.clone(), open.seen.speaker.clone(), open.seen.on_paper);
        if open.searched.as_ref() != Some(&search) {
            open.searched = Some(search);
            let bubble = Bubble {
                text: &open.seen.text,
                speaker: open.seen.speaker.as_deref(),
                last_line: self.last_line,
            };
            let answer = self.finder.find(&bubble);
            let sure = matches!(answer, Answer::Found(_)) && open.key.len() >= SHORT_KEY;
            if open.seen.on_paper || sure {
                if let Answer::Found(m) = &answer {
                    self.last_line = Some(m.line);
                }
                if !matches!(answer, Answer::NotFound) {
                    self.unknown_in_a_row = 0;
                }
                let problem = match subtitle(&self.script, &self.translations, &answer, self.hero.as_ref()) {
                    Subtitle::Show { speaker, vi } => {
                        let since = open.subtitle.as_ref().map_or(now, |s| s.since);
                        let line = match &answer {
                            Answer::Found(m) => {
                                let shown = |en: &str| self.hero.as_ref().map_or_else(|| key(en), |h| key(&h.apply(en)));
                                let rest = &self.script.lines[m.line].sentences[m.sentences.start..];
                                rest.iter().map(|s| shown(&s.en)).collect::<String>().chars().collect()
                            }
                            _ => vec![],
                        };
                        open.subtitle = Some(Vietnamese { speaker, text: vi, since, fits: now, line });
                        None
                    }
                    Subtitle::NotTranslated { ids } => Some((Reason::NotTranslated, ids)),
                    Subtitle::Unsure { ids } => Some((Reason::Unsure, ids)),
                    Subtitle::NotFound => Some((Reason::NotFound, vec![])),
                };
                // The same text read a little worse keeps its subtitle; a
                // longer text must earn its own.
                if first && problem.is_some() {
                    open.subtitle = None;
                }
                open.problem = problem.filter(|_| open.subtitle.is_none());
            } else if first {
                open.subtitle = None;
            }
        }
        if now >= settled + MARK_AFTER {
            self.count_unknown(n);
        }
    }

    /// Counts a finished line that is not in the script, once.
    fn count_unknown(&mut self, n: usize) {
        let open = &mut self.open[n];
        if open.is_unknown() && !open.counted {
            open.counted = true;
            self.unknown_in_a_row += 1;
        }
    }

    fn close(&mut self, now: Duration, open: Open) {
        if open.is_unknown() && !open.counted {
            self.unknown_in_a_row += 1;
        }
        let closed = open.missed.unwrap_or(now);
        if let (Some(shown), Some(s)) = (open.shown(), &open.subtitle) {
            self.leaving.push(Leaving { shown, closed, fits: s.fits });
        }
    }

    fn view(&mut self, now: Duration) -> View {
        let dialogue = self.open.iter().filter_map(|o| o.subtitle.as_ref()).map(|s| s.since);
        let newest = dialogue.chain(self.narration.told.iter().filter_map(|t| t.since)).max();
        self.leaving.retain(|l| {
            let replaced = newest.is_some_and(|since| since >= l.closed);
            now < l.fits + KEEP_UNSEEN && !replaced
        });
        let mut subtitles: Vec<Shown> = self.leaving.iter().map(|l| l.shown.clone()).collect();
        let fits = |o: &&Open| o.subtitle.as_ref().is_some_and(|s| now < s.fits + KEEP_UNSEEN);
        subtitles.extend(self.open.iter().filter(fits).filter_map(Open::shown));
        // A row that looks like paper for a while may be followed as a bubble too.
        let told: Vec<Shown> = self.narration.told.iter().filter_map(|t| self.shown_told(t)).collect();
        subtitles.extend(told.into_iter().filter(|t| self.open.iter().filter(fits).filter_map(Open::shown).all(|s| s.text != t.text)));
        subtitles.sort_by_key(|s| s.bubble);
        let newest = subtitles.last().map(|s| s.bubble);
        for s in &mut subtitles {
            s.older = Some(s.bubble) != newest;
        }
        View {
            subtitles,
            marks: self.open.iter().filter_map(|o| o.mark(now)).collect(),
            wrong_script: self.unknown_in_a_row >= WRONG_SCRIPT_AFTER,
        }
    }
}

impl Open {
    /// The same text, or the same text with more typed after it.
    fn goes_on_as(&self, seen: &SeenBubble) -> bool {
        let new: Vec<char> = key(&seen.text).chars().collect();
        let start = &new[..new.len().min(self.key.len())];
        self.may_be_by(seen)
            && (same_text(&self.key, &new) || (new.len() > self.key.len() && same_text(&self.key, start)))
    }

    /// Only the beginning of a line that was read whole before: OCR sometimes loses the end
    /// of a still text.
    fn is_cut_to(&self, seen: &SeenBubble) -> bool {
        let new: Vec<char> = key(&seen.text).chars().collect();
        self.subtitle.is_some()
            && self.settled.is_some()
            && (SHORT_KEY..self.key.len()).contains(&new.len())
            && self.may_be_by(seen)
            && same_text(&self.key[..new.len()], &new)
    }

    /// The same text somewhere else. Short texts are too common to follow.
    fn moved_to(&self, seen: &SeenBubble) -> bool {
        let new: Vec<char> = key(&seen.text).chars().collect();
        new.len() >= 6 && self.may_be_by(seen) && same_text(&self.key, &new)
    }

    /// False when both names are known and clearly differ.
    fn may_be_by(&self, seen: &SeenBubble) -> bool {
        let (Some(a), Some(b)) = (&self.seen.speaker, &seen.speaker) else { return true };
        let [a, b] = [a, b].map(|name| speaker_key(name).chars().collect::<Vec<_>>());
        distance(&a, &b) * 2 <= a.len().max(b.len())
    }

    fn read_again(&mut self, now: Duration, mut seen: SeenBubble) {
        // A worse read of the same line: what was read whole stays.
        if !self.goes_on_as(&seen) && self.is_cut_to(&seen) {
            if let Some(s) = &mut self.subtitle {
                s.fits = now;
            }
            self.read = now;
            self.misses = 0;
            self.missed = None;
            self.other = None;
            return;
        }
        let new: Vec<char> = key(&seen.text).chars().collect();
        let same = same_text(&self.key, &new);
        // Either the text it was found for, or more of the same script line.
        if let Some(s) = &mut self.subtitle
            && ((same && self.settled.is_some()) || same_text(&new, &s.line[..new.len().min(s.line.len())]))
        {
            s.fits = now;
        }
        if same {
            self.equal += 1;
        } else {
            self.equal = 1;
            self.settled = None;
            self.problem = None;
        }
        self.key = new;
        // A name or paper seen once is known for good.
        seen.speaker = seen.speaker.or(self.seen.speaker.take());
        seen.on_paper |= self.seen.on_paper;
        self.seen = seen;
        self.read = now;
        self.misses = 0;
        self.missed = None;
        self.other = None;
    }

    fn heard(&self) -> Heard {
        let state = match (&self.subtitle, &self.problem) {
            (Some(_), _) => HeardState::Found,
            (None, Some((Reason::NotFound, _))) => HeardState::NotFound,
            (None, Some((Reason::Unsure, _))) => HeardState::Unsure,
            (None, Some((Reason::NotTranslated, _))) => HeardState::NotTranslated,
            (None, None) if self.settled.is_some() && !self.seen.on_paper => HeardState::OffPaper,
            (None, None) => HeardState::Reading,
        };
        Heard {
            bubble: self.number,
            speaker: self.seen.speaker.clone(),
            text: self.seen.text.clone(),
            vi: self.subtitle.as_ref().map(|s| s.text.clone()),
            state,
        }
    }

    fn is_unknown(&self) -> bool {
        self.seen.on_paper && matches!(self.problem, Some((Reason::NotFound, _)))
    }

    fn shown(&self) -> Option<Shown> {
        self.subtitle.as_ref().map(|s| Shown {
            bubble: self.number,
            speaker: s.speaker.clone(),
            text: s.text.clone(),
            area: self.seen.area,
            older: false,
        })
    }

    fn mark(&self, now: Duration) -> Option<Mark> {
        let (reason, ids) = self.problem.clone()?;
        let due = self.settled.is_some_and(|at| now >= at + MARK_AFTER);
        let old = now >= self.read + KEEP_UNSEEN;
        (due && !old && self.seen.on_paper).then_some(Mark { bubble: self.number, area: self.seen.area, reason, ids })
    }
}

/// Equal, or as far apart as one text read twice by OCR may be.
fn same_text(a: &[char], b: &[char]) -> bool {
    a.len().abs_diff(b.len()) <= 1 && distance(a, b) <= allowed(a.len().min(b.len()))
}

fn overlap(a: Area, b: Area) -> bool {
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::play::script::tests::script_of;

    /// No Vietnamese for the Maid's line.
    fn reader() -> Reader {
        let script = script_of(&[
            ("Cook", &["No."]),
            ("Cook", &["No, wait for the soup."]),
            ("Guard", &["Nobody leaves the kitchen tonight.", "Somebody took the silver spoon."]),
            ("Maid", &["The window was open all night."]),
            ("Maid", &["What?"]),
            ("Guard", &["What?"]),
        ]);
        let vi = ["Không.", "Không, đợi súp đã.", "Đêm nay không ai được rời bếp.", "Ai đó đã lấy cái thìa bạc.", "", "Hả?", "Gì cơ?"];
        let sentences = script.lines.iter().flat_map(|l| &l.sentences);
        let rows: Vec<String> = sentences
            .zip(vi)
            .filter(|(_, vi)| !vi.is_empty())
            .map(|(s, vi)| serde_json::json!({ "id": s.id, "en": s.en, "vi": vi }).to_string())
            .collect();
        let (translations, report) = Translations::parse(&rows.join("\n"), &script).unwrap();
        assert_eq!((report.missing, report.refused.len()), (1, 0));
        Reader::new(script, translations, None)
    }

    /// Where a bubble's text starts: left, top.
    type Place = (f32, f32);
    const LOW: Place = (300.0, 750.0);
    const HIGH: Place = (700.0, 180.0);

    fn bubble((left, top): Place, speaker: &str, text: &str) -> SeenBubble {
        let area = Area { left, top, right: left + 20.0 * text.len() as f32, bottom: top + 46.0 };
        let speaker = (!speaker.is_empty()).then(|| speaker.to_string());
        SeenBubble { area, speaker, text: text.to_string(), on_paper: true }
    }

    fn step(reader: &mut Reader, ms: u64, seen: &[(Place, &str, &str)]) -> View {
        reader.step(Duration::from_millis(ms), seen.iter().map(|&(p, s, t)| bubble(p, s, t)).collect())
    }

    /// A read every 250 ms, starting at `from`; returns the last view.
    fn play(reader: &mut Reader, from: u64, reads: &[&[(Place, &str, &str)]]) -> View {
        let mut view = View::default();
        for (n, seen) in reads.iter().enumerate() {
            view = step(reader, from + 250 * n as u64, seen);
        }
        view
    }

    fn texts(view: &View) -> Vec<&str> {
        view.subtitles.iter().map(|s| s.text.as_str()).collect()
    }

    const LEAVES: &str = "Nobody leaves the kitchen tonight.";
    const LEAVES_VI: &str = "Đêm nay không ai được rời bếp.";
    const BOTH: &str = "Nobody leaves the kitchen tonight. Somebody took the silver spoon.";
    const BOTH_VI: &str = "Đêm nay không ai được rời bếp. Ai đó đã lấy cái thìa bạc.";

    #[test]
    fn a_finished_line_shows_its_vietnamese() {
        let mut r = reader();
        assert_eq!(step(&mut r, 0, &[(LOW, "Guard", LEAVES)]), View::default());
        let view = step(&mut r, 250, &[(LOW, "Guard", LEAVES)]);
        assert_eq!(texts(&view), [LEAVES_VI]);
        assert_eq!(view.subtitles[0].speaker, "Guard");
        assert!(!view.subtitles[0].older);
    }

    #[test]
    fn tells_what_became_of_each_text() {
        let at = |place, text, on_paper| SeenBubble { on_paper, ..bubble(place, "", text) };
        let seen = || {
            vec![
                at(LOW, LEAVES, true),
                at(HIGH, "The window was open all night.", true),
                at((0.0, 0.0), "Nothing like this is written.", true),
                at((0.0, 300.0), "Press any button to go on.", false),
                at((0.0, 400.0), "Items", false),
            ]
        };
        let states = |r: &Reader| r.heard().iter().map(|h| h.state).collect::<Vec<_>>();
        let mut r = reader();
        r.step(Duration::ZERO, seen());
        // Text off the paper counts only once it is finished.
        assert_eq!(states(&r), [HeardState::Reading; 3]);
        r.step(Duration::from_millis(250), seen());
        use HeardState::*;
        assert_eq!(states(&r), [Found, NotTranslated, NotFound, OffPaper]);
        assert_eq!((r.heard()[0].text.as_str(), r.heard()[0].vi.as_deref()), (LEAVES, Some(LEAVES_VI)));
    }

    #[test]
    fn a_name_without_its_first_letters_is_made_whole() {
        // The game draws a big first letter over the bubble's edge, and OCR loses it.
        let name = |read: &str, text: &str, reads: u64| {
            let mut r = reader();
            for n in 0..reads {
                step(&mut r, 250 * n, &[(LOW, read, text)]);
            }
            r.heard()[0].speaker.clone().unwrap()
        };
        // Still typing: the only speaker who fits, or what was read.
        assert_eq!(name("uard", "Nobody", 1), "Guard");
        assert_eq!(name("ard", "Nobody", 1), "Guard");
        assert_eq!(name("guard", "Nobody", 1), "Guard");
        assert_eq!(name("ok", "No, wait", 1), "ok");
        assert_eq!(name("Baker", "No, wait", 1), "Baker");
        // Found: the line says who speaks.
        assert_eq!(name("rd", LEAVES, 2), "Guard");
    }

    #[test]
    fn a_line_still_typing_shows_nothing() {
        let mut r = reader();
        for (n, end) in [6, 13, 20, 26, 34].into_iter().enumerate() {
            assert_eq!(step(&mut r, 250 * n as u64, &[(LOW, "Guard", &LEAVES[..end])]), View::default());
        }
    }

    #[test]
    fn a_pause_in_the_middle_then_grows() {
        let mut r = reader();
        let first = play(&mut r, 0, &[&[(LOW, "Guard", LEAVES)], &[(LOW, "Guard", LEAVES)]]);
        let growing = step(&mut r, 500, &[(LOW, "Guard", &BOTH[..45])]);
        assert_eq!(texts(&growing), [LEAVES_VI], "kept while the text grows");
        let last = play(&mut r, 750, &[&[(LOW, "Guard", BOTH)], &[(LOW, "Guard", BOTH)]]);
        assert_eq!(texts(&last), [BOTH_VI]);
        assert_eq!(first.subtitles[0].bubble, last.subtitles[0].bubble);
    }

    #[test]
    fn a_subtitle_goes_when_the_longer_text_is_unknown() {
        let mut r = reader();
        let longer = "Nobody leaves the kitchen tonight. Purple elephants dance on every roof in town.";
        let shown = [(LOW, "Guard", LEAVES)];
        let grown = [(LOW, "Guard", longer)];
        assert_eq!(texts(&play(&mut r, 0, &[&shown, &shown, &grown])), [LEAVES_VI]);
        assert!(step(&mut r, 750, &grown).subtitles.is_empty());
        assert_eq!(step(&mut r, 1750, &grown).marks[0].reason, Reason::NotFound);
    }

    #[test]
    fn one_flickering_letter_still_settles() {
        let mut r = reader();
        let view = play(&mut r, 0, &[
            &[(LOW, "Guard", LEAVES)],
            &[(LOW, "Guard", "Nobody 1eaves the kitchen tonight.")],
            &[(LOW, "Guard", "Nobody leave5 the kitchen tonight.")],
        ]);
        assert_eq!(texts(&view), [LEAVES_VI]);
    }

    #[test]
    fn short_text_needs_a_third_read() {
        let mut r = reader();
        let no = [(LOW, "Cook", "No.")];
        assert!(texts(&play(&mut r, 0, &[&no, &no])).is_empty());
        assert_eq!(texts(&step(&mut r, 500, &no)), ["Không."]);
    }

    #[test]
    fn a_new_line_in_the_same_box_replaces_the_old() {
        let mut r = reader();
        let old = [(LOW, "Guard", LEAVES)];
        play(&mut r, 0, &[&old, &old]);
        let first = step(&mut r, 500, &[(LOW, "Cook", "No, wa")]);
        assert_eq!(texts(&first), [LEAVES_VI]);
        let new = [(LOW, "Cook", "No, wait for the soup.")];
        let view = play(&mut r, 750, &[&new, &new]);
        assert_eq!(texts(&view), ["Không, đợi súp đã."]);
        assert_ne!(view.subtitles[0].bubble, first.subtitles[0].bubble);
    }

    #[test]
    fn a_new_line_with_the_same_first_word() {
        let mut r = reader();
        let (old, new) = ([(LOW, "Cook", "No.")], [(LOW, "Cook", "No, wait for the soup.")]);
        assert_eq!(texts(&play(&mut r, 0, &[&old, &old, &old])), ["Không."]);
        assert_eq!(texts(&play(&mut r, 750, &[&new, &new])), ["Không, đợi súp đã."]);
    }

    #[test]
    fn a_short_line_does_not_stay_under_a_long_one_with_the_same_start() {
        let mut r = reader();
        let no = [(LOW, "Cook", "No.")];
        assert_eq!(texts(&play(&mut r, 0, &[&no, &no, &no])), ["Không."]);
        let long = "No, purple elephants dance on every roof in town tonight.";
        for (ms, end, stays) in [(750, 10, true), (1000, 17, true), (1250, 24, true), (1500, 31, false), (1750, 38, false)] {
            let view = step(&mut r, ms, &[(LOW, "Cook", &long[..end])]);
            assert_eq!(!view.subtitles.is_empty(), stays, "at {ms}");
        }
    }

    #[test]
    fn the_first_half_of_a_line_stays_while_the_rest_is_typed() {
        let mut r = reader();
        let half = [(LOW, "Guard", LEAVES)];
        play(&mut r, 0, &[&half, &half]);
        for (n, end) in [38, 42, 46, 50, 54, 58, 62].into_iter().enumerate() {
            assert_eq!(texts(&step(&mut r, 500 + 250 * n as u64, &[(LOW, "Guard", &BOTH[..end])])), [LEAVES_VI]);
        }
    }

    #[test]
    fn an_old_subtitle_does_not_return_after_a_long_gap() {
        let mut r = reader();
        let line = [(LOW, "Guard", LEAVES)];
        assert_eq!(texts(&play(&mut r, 0, &[&line, &line])), [LEAVES_VI]);
        assert!(step(&mut r, 9000, &[]).subtitles.is_empty());
        let mut r = reader();
        play(&mut r, 0, &[&line, &line]);
        assert_eq!(texts(&step(&mut r, 9000, &line)), [LEAVES_VI], "still there, so still right");
    }

    #[test]
    fn the_same_words_by_someone_else_are_a_new_bubble() {
        let mut r = reader();
        let (maid, guard) = ([(LOW, "Maid", "What?")], [(LOW, "Guard", "What?")]);
        assert_eq!(texts(&play(&mut r, 0, &[&maid, &maid, &maid])), ["Hả?"]);
        assert_eq!(texts(&play(&mut r, 750, &[&guard, &guard, &guard, &guard])), ["Gì cơ?"]);
    }

    #[test]
    fn a_flash_keeps_the_subtitle() {
        let mut r = reader();
        let line = [(LOW, "Guard", LEAVES)];
        let before = play(&mut r, 0, &[&line, &line]);
        for (ms, flash) in [(500, &[][..]), (1000, &[(LOW, "", "N%o l")][..])] {
            assert_eq!(step(&mut r, ms, flash), before);
            assert_eq!(step(&mut r, ms + 250, &line), before);
        }
    }

    #[test]
    fn a_line_that_loses_its_end_keeps_the_whole_subtitle() {
        let mut r = reader();
        let (whole, cut) = ([(LOW, "Guard", BOTH)], [(LOW, "", LEAVES)]);
        let before = play(&mut r, 0, &[&whole, &whole]);
        assert_eq!(texts(&before), [BOTH_VI]);
        for n in 0..12 {
            assert_eq!(step(&mut r, 500 + 250 * n, &cut), before);
        }
        assert_eq!(step(&mut r, 3500, &whole), before);
        // Another line in its place is still a new one.
        let new = [(LOW, "Cook", "No, wait for the soup.")];
        assert_eq!(texts(&play(&mut r, 3750, &[&new, &new, &new])), ["Không, đợi súp đã."]);
    }

    #[test]
    fn a_moving_bubble_keeps_its_number() {
        let mut r = reader();
        let before = play(&mut r, 0, &[&[(LOW, "Guard", LEAVES)], &[(LOW, "Guard", LEAVES)]]);
        let view = step(&mut r, 500, &[(HIGH, "Guard", LEAVES)]);
        assert_eq!(texts(&view), [LEAVES_VI]);
        assert_eq!(view.subtitles[0].bubble, before.subtitles[0].bubble);
        assert_eq!(view.subtitles[0].area.top, 180.0);
    }

    #[test]
    fn two_bubbles_two_subtitles() {
        let mut r = reader();
        let one = [(HIGH, "Guard", LEAVES)];
        let two = [(HIGH, "Guard", LEAVES), (LOW, "Cook", "No, wait for the soup.")];
        let view = play(&mut r, 0, &[&one, &one, &two, &two]);
        assert_eq!(texts(&view), [LEAVES_VI, "Không, đợi súp đã."]);
        assert_eq!([view.subtitles[0].older, view.subtitles[1].older], [true, false]);
    }

    #[test]
    fn a_closed_bubble_leaves_within_a_second() {
        let mut r = reader();
        let line = [(LOW, "Guard", LEAVES)];
        play(&mut r, 0, &[&line, &line]);
        assert_eq!(texts(&play(&mut r, 500, &[&[], &[], &[]])), [LEAVES_VI]);
        // One second after it was last seen, at 250.
        assert!(step(&mut r, 1250, &[]).subtitles.is_empty());
    }

    #[test]
    fn a_closed_bubble_leaves_when_the_next_line_is_ready() {
        let mut r = reader();
        let (old, new) = ([(LOW, "Guard", LEAVES)], [(HIGH, "Cook", "No, wait for the soup.")]);
        play(&mut r, 0, &[&old, &old]);
        assert_eq!(texts(&play(&mut r, 500, &[&new, &new])), ["Không, đợi súp đã."]);
    }

    #[test]
    fn no_match_is_marked_after_a_second() {
        let mut r = reader();
        let line = [(LOW, "Cook", "Purple elephants dance on the roof.")];
        assert!(play(&mut r, 0, &[&line, &line, &line, &line, &line]).marks.is_empty());
        let view = step(&mut r, 1250, &line);
        assert_eq!((view.marks.len(), view.marks[0].reason), (1, Reason::NotFound));
        assert!(play(&mut r, 1500, &[&[], &[]]).marks.is_empty(), "the mark goes with its bubble");
    }

    #[test]
    fn an_old_mark_does_not_return_after_a_long_gap() {
        let mut r = reader();
        let maid = [(LOW, "Maid", "The window was open all night.")];
        assert_eq!(play(&mut r, 0, &[&maid, &maid, &maid, &maid, &maid, &maid]).marks.len(), 1);
        assert_eq!(step(&mut r, 1500, &[]).marks.len(), 1, "one missed read is forgiven");
        assert_eq!(step(&mut r, 1750, &maid).marks.len(), 1);
        assert!(step(&mut r, 60_000, &[]).marks.is_empty());
    }

    #[test]
    fn a_mark_becomes_a_subtitle() {
        let mut r = reader();
        let half = [(LOW, "Guard", "Nobody lxxvxs thx kxtchxn txnxght.")];
        assert_eq!(play(&mut r, 0, &[&half, &half, &half, &half, &half, &half]).marks.len(), 1);
        let good = [(LOW, "Guard", LEAVES)];
        let view = play(&mut r, 1500, &[&good, &good]);
        assert_eq!((texts(&view), view.marks.len()), (vec![LEAVES_VI], 0));
    }

    fn off_paper(text: &str) -> Vec<SeenBubble> {
        vec![SeenBubble { on_paper: false, ..bubble(LOW, "", text) }]
    }

    #[test]
    fn text_off_paper_needs_a_sure_long_match() {
        // Button hints, a short menu word that is also a line, a real line.
        for (text, expected) in [("Auto proceed off", 0), ("No.", 0), (LEAVES, 1)] {
            let mut r = reader();
            let mut view = View::default();
            for n in 0..8 {
                view = r.step(Duration::from_millis(250 * n), off_paper(text));
            }
            assert_eq!((view.subtitles.len(), view.marks.len()), (expected, 0), "{text}");
        }
    }

    #[test]
    fn text_off_paper_that_grows_into_something_unknown_loses_its_subtitle() {
        let mut r = reader();
        let mut view = View::default();
        for n in 0..2 {
            view = r.step(Duration::from_millis(250 * n), off_paper(LEAVES));
        }
        assert_eq!(texts(&view), [LEAVES_VI]);
        for n in 2..4 {
            view = r.step(Duration::from_millis(250 * n), off_paper("Nobody leaves the kitchen tonight. Purple elephants dance on every roof."));
        }
        assert!(view.subtitles.is_empty() && view.marks.is_empty());
    }

    #[test]
    fn a_first_row_that_flashes_off_paper_is_only_wrong_for_one_read() {
        // For one read the first row looks like a name above the second.
        let mut r = reader();
        let good = [(LOW, "Guard", BOTH)];
        let before = play(&mut r, 0, &[&good, &good]);
        assert_eq!(texts(&before), [BOTH_VI]);
        let odd = [(LOW, LEAVES, "Somebody took the silver spoon.")];
        assert_eq!(play(&mut r, 500, &[&odd]), before);
        assert_eq!(play(&mut r, 750, &[&good, &good]), before);
    }

    #[test]
    fn a_bubble_that_fades_in_is_searched_again() {
        let mut r = reader();
        for n in 0..4 {
            r.step(Duration::from_millis(250 * n), off_paper("No."));
        }
        assert_eq!(texts(&step(&mut r, 1000, &[(LOW, "", "No.")])), ["Không."]);
    }

    #[test]
    fn eight_unknown_lines_mean_the_wrong_script() {
        let mut r = reader();
        let names = ["apple", "bridge", "candle", "dragon", "engine", "forest", "guitar", "hammer"];
        let mut ms = 0;
        for (n, name) in names.iter().enumerate() {
            let text = format!("{name} {name} {name} {name}");
            let line = [(LOW, "Cook", text.as_str())];
            let view = play(&mut r, ms, &[&line, &line, &[], &[]]);
            assert_eq!(view.wrong_script, n == 7, "after {}", n + 1);
            ms += 1000;
        }
        let known = [(LOW, "Guard", LEAVES)];
        assert!(!play(&mut r, ms, &[&known, &known]).wrong_script);
    }

    #[test]
    fn one_unknown_line_counts_once() {
        let mut r = reader();
        let line = [(LOW, "Cook", "Purple elephants dance on the roof.")];
        assert!(!play(&mut r, 0, &[&line[..]; 40]).wrong_script);
    }

    #[test]
    fn an_untranslated_line_names_its_ids() {
        let mut r = reader();
        let line = [(LOW, "Maid", "The window was open all night.")];
        let view = play(&mut r, 0, &[&line[..]; 6]);
        assert_eq!(view.marks[0].reason, Reason::NotTranslated);
        assert_eq!(view.marks[0].ids.len(), 1);
        assert!(!view.wrong_script);
    }

    #[test]
    fn a_bubble_of_only_dots_is_nothing() {
        let mut r = reader();
        assert_eq!(play(&mut r, 0, &[&[(LOW, "Cook", "...")][..]; 8]), View::default());
    }
}
