//! Follows the narration: text of the story that stands on the scene itself, not on
//! a speech bubble. The picture behind it may move, so two reads are seldom the
//! same. Here it counts that they agree on the place in the script instead.

use super::bubbles::SeenBubble;
use super::find::{Finder, Match, SHORT_KEY};
use super::key::key;
use crate::ocr::Area;
use std::collections::BTreeMap;
use std::time::Duration;

/// Reads that must agree on a sentence before it is believed.
const AGREE: usize = 2;
/// How long a text may go unread: a flash behind it can hide it for a while.
const KEEP_UNREAD: Duration = Duration::from_secs(2);
/// How long after a sentence a scrap still counts as the beginning of the next one.
const NEXT_WITHIN: Duration = Duration::from_secs(10);

/// One text of the narration on the screen.
pub(super) struct Told {
    pub number: u64,
    /// As it was read last, apart from scraps.
    pub text: String,
    pub area: Area,
    line: usize,
    /// How many reads saw each sentence of the line.
    reads: BTreeMap<usize, usize>,
    /// When it was last read.
    pub read: Duration,
    /// When enough reads agreed for the first time.
    pub since: Option<Duration>,
}

impl Told {
    /// The place in the script, once enough reads agree on it.
    pub fn place(&self) -> Option<Match> {
        let mut sure = self.reads.iter().filter(|(_, reads)| **reads >= AGREE).map(|(sentence, _)| *sentence);
        let first = sure.next()?;
        let last = sure.next_back().unwrap_or(first);
        Some(Match { line: self.line, sentences: first..last + 1, differences: 0 })
    }

    fn is_part_of(&self, m: &Match) -> bool {
        self.line == m.line && m.sentences.clone().any(|s| self.reads.contains_key(&s))
    }
}

#[derive(Default)]
pub(super) struct Narration {
    pub told: Vec<Told>,
    /// The last place that was believed, and when it was last read.
    last: Option<(Match, Duration)>,
}

impl Narration {
    /// Takes the narration out of one read and gives back the rest. A new text gets
    /// its number from `number`.
    pub fn step(&mut self, now: Duration, seen: Vec<SeenBubble>, finder: &Finder, mut number: impl FnMut() -> u64) -> Vec<SeenBubble> {
        let (mut rest, mut places) = (Vec::new(), Vec::<(Match, SeenBubble)>::new());
        for s in seen {
            match self.place_of(now, &s, finder) {
                // OCR may cut one row in two: both halves are the same text.
                Some(m) => match places.iter_mut().find(|(p, _)| p.line == m.line && overlap(p, &m)) {
                    Some((p, whole)) => {
                        p.sentences = p.sentences.start.min(m.sentences.start)..p.sentences.end.max(m.sentences.end);
                        whole.text = format!("{} {}", whole.text, s.text);
                        whole.area = around(whole.area, s.area);
                    }
                    None => places.push((m, s)),
                },
                None => rest.push(s),
            }
        }
        for (m, s) in places {
            let n = self.told.iter().position(|t| t.is_part_of(&m)).unwrap_or_else(|| {
                let new = Told { number: number(), text: String::new(), area: s.area, line: m.line, reads: BTreeMap::new(), read: now, since: None };
                self.told.push(new);
                self.told.len() - 1
            });
            let told = &mut self.told[n];
            // A scrap says less than what was read before it.
            if key(&s.text).chars().count() >= SHORT_KEY || told.text.is_empty() {
                (told.text, told.area) = (s.text, s.area);
            }
            told.read = now;
            for sentence in m.sentences {
                *told.reads.entry(sentence).or_default() += 1;
            }
            if let Some(place) = told.place() {
                told.since.get_or_insert(now);
                self.last = Some((place, now));
            }
        }
        // A text that is gone makes room at once for the next one that is sure.
        let newest = self.told.iter().filter(|t| t.place().is_some()).map(|t| t.number).max();
        self.told.retain(|t| now < t.read + KEEP_UNREAD && (t.read == now || newest.is_none_or(|n| n <= t.number)));
        rest
    }

    /// The narration that this text is. On what looks like a bubble's paper it must
    /// already be followed: a bright, even part of the scene looks like that too.
    fn place_of(&self, now: Duration, s: &SeenBubble, finder: &Finder) -> Option<Match> {
        if s.on_paper {
            return if self.told.is_empty() { None } else { finder.find_plain(&s.text).filter(|m| self.told.iter().any(|t| t.is_part_of(m))) };
        }
        finder.find_plain(&s.text).or_else(|| self.scrap(now, &s.text, finder))
    }

    /// Over a flashing picture OCR may read no more than the first words. Those are too
    /// few to search the script with ("Square Enix" is as long), so they only count as
    /// the beginning of the sentence just told, or of the one after it.
    fn scrap(&self, now: Duration, text: &str, finder: &Finder) -> Option<Match> {
        let (last, _) = self.last.as_ref().filter(|(_, read)| now < *read + NEXT_WITHIN)?;
        let sentence = last.sentences.clone().chain([last.sentences.end]).find(|&s| finder.begins(last.line, s, text))?;
        Some(Match { line: last.line, sentences: sentence..sentence + 1, differences: 0 })
    }
}

fn overlap(a: &Match, b: &Match) -> bool {
    a.sentences.start < b.sentences.end && b.sentences.start < a.sentences.end
}

fn around(a: Area, b: Area) -> Area {
    Area { left: a.left.min(b.left), top: a.top.min(b.top), right: a.right.max(b.right), bottom: a.bottom.max(b.bottom) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::play::script::tests::script_of;
    use crate::play::{HeardState, Reader, Script, Translations, View};

    fn script() -> Script {
        let mut script = script_of(&[
            ("Narration", &[
                "The kitchen was cold and the kettle was silent.",
                "Nobody had seen the cook since the first snow of winter.",
                "Then the soup began to sing.",
            ]),
            ("On-screen", &["The end of the first winter"]),
            ("Cook", &["Who has taken my wooden spoon again?"]),
            ("Narration", &["The end of the first winter"]),
        ]);
        for n in [0, 1, 3] {
            script.lines[n].plain = true;
        }
        script
    }

    fn reader() -> Reader {
        let script = script();
        let rows: Vec<String> = script.lines.iter().flat_map(|l| &l.sentences)
            .map(|s| serde_json::json!({"id": s.id, "en": s.en, "vi": format!("vi {}", s.id)}).to_string())
            .collect();
        let (translations, _) = Translations::parse(&rows.join("\n"), &script).unwrap();
        Reader::new(script, translations, None)
    }

    fn on_scene(texts: &[&str]) -> Vec<SeenBubble> {
        let area = |n: usize| Area { left: 300.0, top: 500.0 + 100.0 * n as f32, right: 1600.0, bottom: 560.0 + 100.0 * n as f32 };
        texts.iter().enumerate().map(|(n, t)| SeenBubble { area: area(n), speaker: None, text: t.to_string(), on_paper: false }).collect()
    }

    /// Four reads a second, one entry each.
    fn play(r: &mut Reader, from: u64, reads: &[&[&str]]) -> Vec<View> {
        reads.iter().enumerate().map(|(n, texts)| r.step(Duration::from_millis(250 * (from + n as u64)), on_scene(texts))).collect()
    }

    fn shown(view: &View) -> Vec<&str> {
        view.subtitles.iter().map(|s| s.text.as_str()).collect()
    }

    #[test]
    fn reads_that_differ_but_agree_on_the_place_are_enough() {
        let mut r = reader();
        let views = play(&mut r, 0, &[
            &["The kitcnen wa5 cold and tne kett1e wos silent"],
            &["kitchen was co|d and the kettie wa"],
        ]);
        assert!(views[0].subtitles.is_empty());
        assert_eq!(shown(&views[1]), ["vi l0.0"]);
        assert_eq!(views[1].subtitles[0].speaker, "");
    }

    #[test]
    fn a_flash_behind_the_text_does_not_take_its_subtitle() {
        let mut r = reader();
        let text: &[&str] = &["The kitchen was cold and the kettle was silent."];
        let views = play(&mut r, 0, &[text, text, &[], &["Tkit#"], &[], &[], text]);
        assert!(views[1..].iter().all(|v| shown(v) == ["vi l0.0"]));
        assert!(views[1..].iter().all(|v| v.subtitles[0].bubble == views[1].subtitles[0].bubble));
        assert!(play(&mut r, 15, &[&[]])[0].subtitles.is_empty());
    }

    #[test]
    fn the_next_text_takes_the_place_of_the_one_before() {
        let mut r = reader();
        let (one, two): (&[&str], &[&str]) = (&["The kitchen was cold and the kettle was silent."], &["Then the soup began to sing."]);
        let views = play(&mut r, 0, &[one, one, two, two]);
        assert_eq!(shown(&views[2]), ["vi l0.0"]);
        assert_eq!(shown(&views[3]), ["vi l0.2"]);
    }

    #[test]
    fn a_row_in_two_pieces_is_one_subtitle() {
        let mut r = reader();
        let views = play(&mut r, 0, &[&["Nobody had seen the c", "first snow of winter"] as &[&str]; 2]);
        assert_eq!(shown(&views[1]), ["vi l0.1"]);
    }

    #[test]
    fn sentences_on_the_screen_together_are_shown_together() {
        let mut r = reader();
        let views = play(&mut r, 0, &[&["silent. Nobody had seen the cook since the first snow of winter. Then the soup began to sing."] as &[&str]; 2]);
        assert_eq!(shown(&views[1]), ["vi l0.1 vi l0.2"]);
    }

    /// The script may hold the same words twice, one after the other.
    #[test]
    fn the_same_words_in_two_places_are_found() {
        let mut r = reader();
        let views = play(&mut r, 0, &[&["The end of the first winter"] as &[&str]; 2]);
        assert_eq!(shown(&views[1]), ["vi l1.0"]);
    }

    #[test]
    fn menus_scraps_and_badly_read_dialogue_show_nothing() {
        let mut r = reader();
        let menu: &[&str] = &["Start Game", "The first", "Enter Your Birthday", "Wno nas takem my w0oden sp00m aga1n"];
        assert!(play(&mut r, 0, &[menu; 8]).iter().all(|v| v.subtitles.is_empty() && v.marks.is_empty()));
    }

    #[test]
    fn it_is_heard_with_its_vietnamese_and_without_a_name() {
        let mut r = reader();
        play(&mut r, 0, &[&["Then the soup began to sing."] as &[&str]; 2]);
        let heard = r.heard();
        assert_eq!(heard.len(), 1);
        assert_eq!((heard[0].state, heard[0].speaker.as_deref(), heard[0].vi.as_deref()), (HeardState::Found, None, Some("vi l0.2")));
    }

    const COLD: &str = "The kitchen was cold and the kettle was silent.";
    const COOK: &str = "Nobody had seen the cook since the first snow of winter.";

    /// Too short to search the script with, but it is how the next sentence begins.
    #[test]
    fn scraps_of_the_next_sentence_are_enough_right_after_the_one_before() {
        let mut r = reader();
        let views = play(&mut r, 0, &[&[COLD], &[COLD], &[], &[], &["Nobody had"], &["I, body", "had s"], &[], &["Nobody; ha"]]);
        assert_eq!(shown(&views[6]), ["vi l0.0"]);
        assert_eq!(shown(&views[7]), ["vi l0.1"]);
    }

    #[test]
    fn scraps_count_nowhere_else() {
        let scrap: &[&str] = &["Nobody had"];
        // Nothing was told before.
        assert!(play(&mut reader(), 0, &[scrap; 8]).iter().all(|v| v.subtitles.is_empty()));
        // The sentence before was too long ago.
        let mut r = reader();
        play(&mut r, 0, &[&[COLD], &[COLD]]);
        assert!(play(&mut r, 60, &[scrap; 8]).iter().all(|v| v.subtitles.is_empty()));
        // Not the beginning, one letter wrong, too short, or a later sentence.
        for other in ["seen the co", "Nobodv had", "Nobody", "Then the so"] {
            let mut r = reader();
            let views = play(&mut r, 0, &[&[COLD] as &[&str], &[COLD], &[other], &[other], &[other]]);
            assert!(views[1..].iter().all(|v| shown(v) == ["vi l0.0"]), "{other}");
        }
    }

    #[test]
    fn a_scrap_keeps_its_subtitle_and_what_was_read_before() {
        let mut r = reader();
        let views = play(&mut r, 0, &[&[COLD] as &[&str], &[COLD], &["The kitchen"], &["The kitchen"], &["The kitchen"], &["The kitchen"],
            &["The kitchen"], &["The kitchen"], &["The kitchen"], &["The kitchen"], &["The kitchen"], &["The kitchen"]]);
        assert!(views[1..].iter().all(|v| shown(v) == ["vi l0.0"]));
        assert_eq!(r.heard()[0].text, COLD);
    }

    /// A bright and even part of the scene looks like a bubble's paper.
    #[test]
    fn a_scene_that_looks_like_paper_for_a_while_gives_one_subtitle() {
        for paper in [[false, false, true, true, true, true, false], [true, true, true, false, false, true, true], [true, false, true, false, true, false, true]] {
            let mut r = reader();
            for (n, on_paper) in paper.into_iter().enumerate() {
                let seen = on_scene(&[COLD]).into_iter().map(|s| SeenBubble { on_paper, ..s }).collect();
                let view = r.step(Duration::from_millis(250 * n as u64), seen);
                assert!(view.subtitles.len() <= 1 && view.marks.is_empty(), "read {n} of {paper:?}");
                assert!(n < 3 || shown(&view) == ["vi l0.0"], "read {n} of {paper:?}");
            }
        }
    }

    #[test]
    fn dialogue_takes_the_place_of_narration_that_is_gone() {
        let mut r = reader();
        play(&mut r, 0, &[&[COLD], &[COLD]]);
        let spoon = || vec![SeenBubble { on_paper: true, speaker: Some("Cook".into()), ..on_scene(&["Who has taken my wooden spoon again?"]).remove(0) }];
        assert_eq!(shown(&r.step(Duration::from_millis(500), spoon())), ["vi l0.0"]);
        assert_eq!(shown(&r.step(Duration::from_millis(750), spoon())), ["vi l2.0"]);
    }

    #[test]
    fn narration_takes_the_place_of_dialogue_that_is_gone() {
        let mut r = reader();
        let spoon = || vec![SeenBubble { on_paper: true, speaker: Some("Cook".into()), ..on_scene(&["Who has taken my wooden spoon again?"]).remove(0) }];
        r.step(Duration::ZERO, spoon());
        assert_eq!(shown(&r.step(Duration::from_millis(250), spoon())), ["vi l2.0"]);
        assert_eq!(shown(&play(&mut r, 2, &[&[COOK], &[COOK]])[1]), ["vi l0.1"]);
    }

    /// Someone may speak while the text still stands on the scene.
    #[test]
    fn dialogue_and_narration_together_are_both_shown() {
        let mut r = reader();
        let both = || {
            let mut seen = on_scene(&[COLD, "Who has taken my wooden spoon again?"]);
            (seen[1].on_paper, seen[1].speaker) = (true, Some("Cook".into()));
            seen
        };
        let views: Vec<View> = (0..8).map(|n| r.step(Duration::from_millis(250 * n), both())).collect();
        assert!(views[1..].iter().all(|v| shown(v) == ["vi l0.0", "vi l2.0"]));
    }
}
