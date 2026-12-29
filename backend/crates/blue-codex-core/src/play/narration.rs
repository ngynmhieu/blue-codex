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
    /// How many reads saw each sentence of the line, and when the last one did.
    reads: BTreeMap<usize, (usize, Duration)>,
    /// When it was last read.
    pub read: Duration,
    /// When enough reads agreed for the first time.
    pub since: Option<Duration>,
}

impl Told {
    /// The place in the script, once enough reads agree on it.
    pub fn place(&self) -> Option<Match> {
        let mut sure = self.reads.iter().filter(|(_, (reads, _))| *reads >= AGREE).map(|(sentence, _)| *sentence);
        let first = sure.next()?;
        let last = sure.next_back().unwrap_or(first);
        Some(Match { line: self.line, sentences: first..last + 1, differences: 0 })
    }

    fn is_part_of(&self, m: &Match) -> bool {
        self.line == m.line && m.sentences.clone().any(|s| self.reads.contains_key(&s))
    }

    fn saw(&mut self, sentence: usize, reads: usize, at: Duration) {
        let seen = self.reads.entry(sentence).or_insert((0, at));
        *seen = (seen.0 + reads, seen.1.max(at));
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
    /// its number from `number`. `last_line` is the last line of the script found so far.
    pub fn step(&mut self, now: Duration, seen: Vec<SeenBubble>, finder: &Finder, last_line: Option<usize>, mut number: impl FnMut() -> u64) -> Vec<SeenBubble> {
        self.told.retain(|t| now < t.read + KEEP_UNREAD);
        let (mut rest, mut places) = (Vec::new(), Vec::<(Match, SeenBubble)>::new());
        for s in seen {
            match self.place_of(now, &s, finder, last_line) {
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
            // Two pieces of one text that are now read together.
            while let Some(other) = (n + 1..self.told.len()).find(|&o| self.told[o].is_part_of(&m)) {
                for (sentence, (reads, read)) in self.told.remove(other).reads {
                    self.told[n].saw(sentence, reads, read);
                }
            }
            let told = &mut self.told[n];
            // A scrap says less than what was read before it.
            if key(&s.text).chars().count() >= SHORT_KEY || told.text.is_empty() {
                (told.text, told.area) = (s.text, s.area);
            }
            told.read = now;
            for sentence in m.sentences.clone() {
                told.saw(sentence, 1, now);
            }
            // What has left the screen leaves the subtitle too.
            told.reads.retain(|_, (_, read)| now < *read + KEEP_UNREAD);
            if let Some(place) = told.place() {
                told.since.get_or_insert(now);
                self.last = Some((place, now));
            }
        }
        // A text that is gone makes room at once for the next one that is sure.
        let newest = self.told.iter().filter_map(|t| t.since).max();
        self.told.retain(|t| newest.is_none_or(|since| since <= t.read));
        rest
    }

    /// The narration that this text is. On what looks like a bubble's paper it must
    /// already be followed, and have no speaker: a bright, even part of the scene looks
    /// like that too. The same words may stand in the script twice; then it is the one
    /// that is followed, or the next one after the last text found.
    fn place_of(&self, now: Duration, s: &SeenBubble, finder: &Finder, last_line: Option<usize>) -> Option<Match> {
        if s.on_paper && (s.speaker.is_some() || self.told.is_empty()) {
            return None;
        }
        let mut found = finder.find_plain(&s.text);
        if let Some(n) = found.iter().position(|m| self.told.iter().any(|t| t.is_part_of(m))) {
            return Some(found.swap_remove(n));
        }
        if s.on_paper {
            return None;
        }
        if found.is_empty() {
            return self.scrap(now, &s.text, finder);
        }
        let line = last_line.unwrap_or(0);
        let sentence = self.last.as_ref().filter(|(m, _)| m.line == line).map_or(0, |(m, _)| m.sentences.start);
        let next = found.iter().position(|m| (m.line, m.sentences.start) >= (line, sentence)).unwrap_or(0);
        Some(found.swap_remove(next))
    }

    /// Over a flashing picture OCR may read no more than the first words. Those are too
    /// few to search the script with ("Square Enix" is as long), so they only count as
    /// the beginning of the sentence just told, or of the one after it.
    fn scrap(&self, now: Duration, text: &str, finder: &Finder) -> Option<Match> {
        let (last, _) = self.last.as_ref().filter(|(_, read)| now < *read + NEXT_WITHIN)?;
        let mut begun = (last.sentences.start..=last.sentences.end).filter(|&s| finder.begins(last.line, s, text));
        // Two sentences that begin alike: it may be either.
        let sentence = begun.next().filter(|_| begun.next().is_none())?;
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

    fn reader_of(lines: &[(&str, &[&str])]) -> Reader {
        let mut script = script_of(lines);
        for line in &mut script.lines {
            line.plain = line.speaker == "Narration";
        }
        let rows: Vec<String> = script.lines.iter().flat_map(|l| &l.sentences)
            .map(|s| serde_json::json!({"id": s.id, "en": s.en, "vi": format!("vi {}", s.id)}).to_string()).collect();
        let (translations, _) = Translations::parse(&rows.join("\n"), &script).unwrap();
        Reader::new(script, translations, None)
    }

    fn said(speaker: &str, text: &str) -> SeenBubble {
        SeenBubble { on_paper: true, speaker: Some(speaker.into()), area: Area { left: 300.0, top: 800.0, right: 1500.0, bottom: 850.0 }, text: text.into() }
    }

    const HUNGRY: &str = "The soup is ready and the king is hungry.";
    const ANGRY: &str = "The soup is ready and the king is angry.";

    #[test]
    fn dialogue_that_sounds_like_the_narration_before_it_stays_dialogue() {
        let mut r = reader_of(&[("Narration", &[HUNGRY]), ("Maid", &[ANGRY])]);
        play(&mut r, 0, &[&[HUNGRY], &[HUNGRY]]);
        r.step(Duration::from_millis(500), vec![said("Maid", ANGRY)]);
        let view = r.step(Duration::from_millis(750), vec![said("Maid", ANGRY)]);
        assert_eq!((shown(&view), view.subtitles[0].speaker.as_str()), (vec!["vi l1.0"], "Maid"));
    }

    #[test]
    fn a_better_fitting_line_of_dialogue_is_not_narration() {
        let mut r = reader_of(&[("Narration", &[HUNGRY]), ("Maid", &[ANGRY])]);
        assert_eq!(shown(&play(&mut r, 0, &[&[ANGRY] as &[&str]; 3])[2]), ["vi l1.0"]);
    }

    #[test]
    fn a_short_menu_word_like_a_title_is_not_the_title() {
        let mut r = reader_of(&[("Narration", &["The Second Kitchen"])]);
        assert!(play(&mut r, 0, &[&["The Secret Kitchen"] as &[&str]; 6]).iter().all(|v| v.subtitles.is_empty()));
        assert_eq!(shown(&play(&mut r, 10, &[&["The Secnd Kitcnen"] as &[&str]; 2])[1]), ["vi l0.0"]);
    }

    #[test]
    fn a_sentence_that_left_the_screen_leaves_the_subtitle() {
        let mut r = reader();
        let (one, two) = (format!("{COLD} {COOK}"), format!("{COOK} Then the soup began to sing."));
        let (one, two): (&[&str], &[&str]) = (&[&one], &[&two]);
        let views = play(&mut r, 0, &[one, one, two, two, two, two, two, two, two, two, two]);
        assert_eq!(shown(&views[1]), ["vi l0.0 vi l0.1"]);
        assert_eq!(shown(&views[10]), ["vi l0.1 vi l0.2"]);
    }

    #[test]
    fn narration_that_stays_does_not_move_the_search_back() {
        let mut r = reader_of(&[("Narration", &[COLD]), ("Cook", &["What is it now?"]), ("Maid", &["a"]), ("Maid", &["b"]), ("Maid", &["c"]), ("Maid", &["d"]),
            ("Maid", &["e"]), ("Cook", &["The bread is burning again."]), ("Cook", &["What is it now?"])]);
        let mut at = 0;
        let mut both = |r: &mut Reader, text: &str| {
            at += 250;
            let mut seen = on_scene(&[COLD]);
            seen.push(said("Cook", text));
            r.step(Duration::from_millis(at), seen)
        };
        for _ in 0..3 {
            both(&mut r, "The bread is burning again.");
        }
        let last = (0..6).map(|_| both(&mut r, "What is it now?")).last().unwrap();
        assert_eq!(shown(&last), ["vi l0.0", "vi l8.0"]);
    }

    #[test]
    fn a_flash_over_one_of_two_texts_takes_neither() {
        let mut r = reader();
        let views = play(&mut r, 0, &[&[COLD, "The end of the first winter"] as &[&str], &[COLD, "The end of the first winter"], &["The end of the first winter"], &[COLD, "The end of the first winter"]]);
        assert!(views[1..].iter().all(|v| v.subtitles.len() == 2));
        assert_eq!(views[3], views[1]);
    }

    #[test]
    fn the_same_words_come_in_the_order_of_the_script() {
        let mut r = reader_of(&[("Narration", &["The next morning"]), ("Narration", &[COLD]), ("Narration", &["The next morning"])]);
        let morning: &[&str] = &["The next morning"];
        assert_eq!(shown(&play(&mut r, 0, &[morning; 2])[1]), ["vi l0.0"]);
        play(&mut r, 20, &[&[COLD] as &[&str]; 2]);
        let views = play(&mut r, 40, &[morning; 4]);
        assert!(views[1..].iter().all(|v| shown(v) == ["vi l2.0"]));
    }

    #[test]
    fn two_pieces_that_become_one_text_give_one_subtitle() {
        let mut r = reader();
        let whole = format!("{COLD} {COOK}");
        let (apart, together): (&[&str], &[&str]) = (&[COLD, COOK], &[&whole]);
        assert_eq!(shown(&play(&mut r, 0, &[apart, apart, together])[2]), ["vi l0.0 vi l0.1"]);
    }

    #[test]
    fn one_read_after_a_long_gap_is_not_enough() {
        let mut r = reader();
        play(&mut r, 0, &[&[COLD], &[COLD]]);
        assert!(play(&mut r, 400, &[&[COLD]])[0].subtitles.is_empty());
    }

    #[test]
    fn dialogue_that_is_a_piece_of_narration_stays_dialogue() {
        let mut r = reader_of(&[("Narration", &["At night the maid went to the copper kitchen to count the spoons."]), ("Maid", &["The copper kitchen?"])]);
        let line: &[&str] = &["The copper kitchen?"];
        assert!(play(&mut r, 0, &[line; 6])[1..].iter().all(|v| shown(v) == ["vi l1.0"]));
    }

    #[test]
    fn narration_believed_again_after_a_flash_does_not_move_the_search_back() {
        let mut r = reader_of(&[("Narration", &[COLD]), ("Cook", &["What is it now?"]), ("Maid", &["a"]), ("Maid", &["b"]), ("Maid", &["c"]), ("Maid", &["d"]),
            ("Maid", &["e"]), ("Cook", &["The bread is burning again."]), ("Cook", &["What is it now?"])]);
        let mut at = 0;
        let mut step = |cold: bool, text: &str| {
            at += 250;
            let mut seen = if cold { on_scene(&[COLD]) } else { vec![] };
            seen.push(said("Cook", text));
            r.step(Duration::from_millis(at), seen)
        };
        let bread = "The bread is burning again.";
        for (cold, text) in [(true, "The"), (true, "The bread"), (true, bread), (false, bread), (true, bread), (true, bread), (true, bread)] {
            step(cold, text);
        }
        let last = (0..6).map(|_| step(true, "What is it now?")).last().unwrap();
        assert!(shown(&last).contains(&"vi l8.0") && !shown(&last).contains(&"vi l1.0"));
    }

    #[test]
    fn a_scrap_that_begins_two_sentences_counts_for_neither() {
        let mut r = reader_of(&[("Narration", &["The king waited for his soup all evening.", "The king waited for his crown."])]);
        let soup: &[&str] = &["The king waited for his soup all evening."];
        play(&mut r, 0, &[soup; 2]);
        assert!(play(&mut r, 2, &[&["The king wa"] as &[&str]; 10]).last().unwrap().subtitles.is_empty());
    }

    #[test]
    fn a_row_that_flickers_like_paper_does_not_show_its_subtitle_twice() {
        let mut r = reader();
        for n in 0..16 {
            let mut seen = on_scene(&[COLD, "kettle was silent."]);
            seen[1].on_paper = n % 2 == 0;
            let view = r.step(Duration::from_millis(250 * n), seen);
            assert!(view.subtitles.len() <= 1, "read {n}");
        }
    }
}
