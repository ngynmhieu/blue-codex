//! Looks up every possible bubble of the real script. It needs personal data,
//! so it is ignored by default, and it prints counts and sentence ids only:
//! the script is full of story spoilers. Run it from the repo root with
//!
//! cargo test --release --manifest-path backend/Cargo.toml -p blue-codex-core --test whole_script -- --ignored --nocapture

use blue_codex_core::play::{Answer, Bubble, Finder, Script};
use std::path::Path;
use std::time::Instant;

/// Fixed-seed random numbers, so every run damages the text the same way.
struct Dice(u64);

impl Dice {
    fn throw(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0 >> 16
    }

    /// True once in `n` throws, on average.
    fn one_in(&mut self, n: u64) -> bool {
        self.throw().is_multiple_of(n)
    }

    /// A number under `n`, or 0.
    fn below(&mut self, n: usize) -> usize {
        self.throw() as usize % n.max(1)
    }
}

/// What the search gets to see of a bubble.
#[derive(Clone, Copy)]
enum Text {
    AsWritten,
    Damaged,
    /// The player pressed on before the line finished.
    CutShort,
}

/// The slips OCR makes: lost spaces, swapped marks, look-alike letters.
fn damage(text: &str, dice: &mut Dice) -> String {
    let mut out = String::new();
    let mut rest = text;
    while let Some(c) = rest.chars().next() {
        let mut used = c.len_utf8();
        match c {
            ' ' if dice.one_in(15) => {}
            ',' if dice.one_in(4) => out.push('.'),
            '.' if dice.one_in(4) => out.push(','),
            c if c.is_alphabetic() && dice.one_in(40) => match c {
                'r' if rest.starts_with("rn") => {
                    out.push('m');
                    used = 2;
                }
                'm' => out.push_str("rn"),
                'l' => out.push('I'),
                'I' => out.push('l'),
                'o' => out.push('0'),
                'e' => out.push('c'),
                'c' => out.push('e'),
                'h' => out.push('b'),
                'b' => out.push('h'),
                other => out.push(other),
            },
            c => out.push(c),
        }
        rest = &rest[used..];
    }
    out
}

#[derive(Default)]
struct Count {
    total: usize,
    right: usize,
    unsure: Vec<String>,
    not_found: Vec<String>,
    wrong: Vec<String>,
    all_ms: f64,
    slowest_ms: f64,
}

#[test]
#[ignore = "needs the personal game script in data/games/fft"]
fn whole_script() {
    let game = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../data/games/fft");
    let script = Script::load(&game).unwrap();
    let finder = Finder::new(&script);
    let n = script.lines.len();

    // name, what happens to the text, speaker known, last line from the line's own index
    type Situation = (&'static str, Text, bool, fn(usize, usize) -> Option<usize>);
    let situations: [Situation; 5] = [
        ("clean", Text::AsWritten, true, |i, _| i.checked_sub(1)),
        ("ocr", Text::Damaged, true, |i, _| i.checked_sub(1)),
        ("cold", Text::Damaged, false, |_, _| None),
        ("jump", Text::Damaged, true, |i, n| Some((i + 1187) % n)),
        ("early", Text::CutShort, true, |i, _| i.checked_sub(1)),
    ];
    // The situations do not depend on each other, so they run side by side.
    let look_up = |(name, how, with_speaker, last): Situation| {
        let mut dice = Dice(0x5eed_b1ce_c0de);
        let mut count = Count::default();
        for (i, line) in script.lines.iter().enumerate() {
            for size in 1..=3 {
                for start in 0..(line.sentences.len() + 1).saturating_sub(size) {
                    let words: Vec<&str> = line.sentences[start..start + size].iter().map(|s| s.en.as_str()).collect();
                    let mut text = words.join(" ");
                    match how {
                        Text::AsWritten => {}
                        Text::Damaged => text = damage(&text, &mut dice),
                        Text::CutShort => {
                            let gaps: Vec<usize> = text.match_indices(' ').map(|(at, _)| at).collect();
                            let Some(at) = gaps.get(dice.below(gaps.len())) else { continue };
                            text.truncate(*at);
                        }
                    }
                    let speaker = with_speaker.then_some(line.speaker.as_str());
                    let clock = Instant::now();
                    let answer = finder.find(&Bubble { text: &text, speaker, last_line: last(i, n) });
                    let ms = clock.elapsed().as_secs_f64() * 1000.0;
                    count.slowest_ms = count.slowest_ms.max(ms);
                    count.all_ms += ms;
                    count.total += 1;
                    let id = format!("{}+{size}", line.sentences[start].id);
                    match answer {
                        Answer::Found(m) if m.line == i && m.sentences == (start..start + size) => count.right += 1,
                        // Cut short, it may cover fewer of its sentences.
                        Answer::Found(m) if matches!(how, Text::CutShort) && m.line == i => count.right += 1,
                        Answer::Found(_) => count.wrong.push(id),
                        Answer::Unsure(_) => count.unsure.push(id),
                        Answer::NotFound => count.not_found.push(id),
                    }
                }
            }
        }
        (name, count)
    };
    let mut counts = std::thread::scope(|scope| {
        let look_up = &look_up;
        situations.map(|s| scope.spawn(move || look_up(s))).map(|t| t.join().unwrap())
    });
    let slowest_ms = counts.iter().map(|(_, c)| c.slowest_ms).fold(0.0, f64::max);
    let average_ms = counts.iter().map(|(_, c)| c.all_ms / c.total as f64).sum::<f64>() / counts.len() as f64;

    println!("| Situation | Bubbles | Right | Unsure | Not found | Wrong |");
    println!("|---|---|---|---|---|---|");
    for (name, c) in &counts {
        let share = c.right as f64 * 100.0 / c.total as f64;
        println!("| {name} | {} | {} ({share:.1} %) | {} | {} | {} |", c.total, c.right, c.unsure.len(), c.not_found.len(), c.wrong.len());
    }
    println!("search time: {average_ms:.1} ms on average, {slowest_ms:.1} ms at most");
    for (name, c) in &mut counts {
        for (kind, ids) in [("wrong", &mut c.wrong), ("not found", &mut c.not_found), ("unsure", &mut c.unsure)] {
            let shown = ids.len().min(20);
            println!("{name}, {kind}: {}", ids[..shown].join(" "));
        }
    }

    let [clean, ocr, cold, jump, early] = counts.map(|(_, c)| c);
    assert_eq!(clean.wrong.len(), 0, "clean text matched a wrong place");
    assert!(clean.right * 1000 >= clean.total * 990, "clean text: under 99 % right");
    assert_eq!(ocr.wrong.len(), 0, "damaged text matched a wrong place");
    assert!(ocr.right * 1000 >= ocr.total * 990, "damaged text: under 99 % right");
    assert_eq!(cold.wrong.len(), 0, "damaged text without help matched a wrong place");
    assert_eq!(jump.wrong.len(), 0, "damaged text after a loaded save matched a wrong place");
    // Cut short, "No" may be "No." or the start of a longer line by the same
    // speaker. The reader's extra check for short text is the cure for that.
    assert!(early.wrong.len() * 1000 <= early.total * 15, "cut-short text: over 1.5 % wrong");
    assert!(slowest_ms < 50.0, "a search took {slowest_ms:.1} ms");
}
