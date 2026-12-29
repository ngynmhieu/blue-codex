//! Puts the words of one picture back together: which rows belong together, and
//! whether they are dialogue (on a speech bubble, with a speaker) or plain text
//! on the scene: narration, a sign, a menu.

use crate::ocr::{Area, Picture, TextLine, Word};

/// Paper is at least this bright in the middle of the range...
const PAPER: u8 = 120;
/// ...and nearly even: its brightest parts are not much brighter.
const PAPER_SPREAD: u8 = 30;

/// One block of text in one picture.
#[derive(Debug, Clone, PartialEq)]
pub struct SeenBubble {
    /// The text only, without the speaker's name.
    pub area: Area,
    /// Only text on a speech bubble has one.
    pub speaker: Option<String>,
    pub text: String,
    /// The words stand on a speech bubble, not on a menu or the scene.
    pub on_paper: bool,
}

/// Rows of text that belong together.
struct Block {
    area: Area,
    text: String,
    rows: usize,
    /// The tallest row, about the size of the letters.
    height: f32,
    on_paper: bool,
}

/// The speech bubbles of one picture, top to bottom, then left to right.
pub fn group(picture: &Picture, lines: Vec<TextLine>) -> Vec<SeenBubble> {
    let mut rows: Vec<Block> = lines.into_iter().flat_map(split).collect();
    for row in &mut rows {
        row.on_paper = on_paper(picture, row.area);
    }
    rows.sort_by(|a, b| a.area.top.total_cmp(&b.area.top).then(a.area.left.total_cmp(&b.area.left)));
    let named: Vec<bool> = rows.iter().map(|row| rows.iter().any(|text| names(row, text))).collect();
    let mut blocks: Vec<Block> = Vec::new();
    for (row, is_name) in rows.into_iter().zip(named) {
        match blocks.iter_mut().find(|block| continues(block, &row, is_name)) {
            Some(block) => {
                block.area = around(block.area, row.area);
                block.text = format!("{} {}", block.text, row.text);
                block.rows += 1;
                block.height = block.height.max(row.height);
            }
            None => blocks.push(row),
        }
    }

    // One row may lie at the bubble's edge; the whole text decides.
    for block in &mut blocks {
        block.on_paper = on_paper(picture, block.area);
    }
    // The speaker is the nearest name that stands over the block.
    let speaker = |b: &Block| {
        let away = |n: &usize| (b.area.top - blocks[*n].area.bottom).abs();
        (0..blocks.len()).filter(|&n| names(&blocks[n], b)).min_by(|n, m| away(n).total_cmp(&away(m)))
    };
    let speakers: Vec<Option<usize>> = blocks.iter().map(speaker).collect();
    blocks
        .iter()
        .zip(&speakers)
        .enumerate()
        .filter(|(n, _)| !speakers.contains(&Some(*n)))
        .map(|(_, (block, speaker))| SeenBubble {
            area: block.area,
            speaker: speaker.map(|n| blocks[n].text.clone()),
            text: block.text.clone(),
            on_paper: block.on_paper,
        })
        .collect()
}

/// Two bubbles at the same height can come back as one row. A wide gap
/// between words is where the second one starts.
fn split(line: TextLine) -> Vec<Block> {
    let height = line.words.iter().map(|w| w.area.bottom - w.area.top).fold(0.0, f32::max);
    let mut rows: Vec<Block> = Vec::new();
    for Word { text, area } in line.words {
        match rows.last_mut() {
            Some(row) if area.left - row.area.right <= 1.5 * height => {
                row.area = around(row.area, area);
                row.text = format!("{} {text}", row.text);
                row.height = row.area.bottom - row.area.top;
            }
            _ => rows.push(Block { area, text, rows: 1, height: area.bottom - area.top, on_paper: false }),
        }
    }
    rows
}

/// The row is the next row of the block: just under it, at the same left edge.
/// Not when the paper only starts with this row: then the one above is a name.
/// Two rows on paper are never a name and its text, so there the left edges may
/// differ by the letter or two that OCR sometimes loses. Narration on the scene
/// has centred rows instead; a speaker's name is no such row.
fn continues(block: &Block, row: &Block, is_name: bool) -> bool {
    let height = block.height.max(row.height);
    let gap = row.area.top - block.area.bottom;
    let after_name = row.on_paper && !block.on_paper;
    let shift = if row.on_paper && block.on_paper { 1.5 } else { 0.3 };
    let same_left = (row.area.left - block.area.left).abs() < shift * height;
    let middle = |a: Area| (a.left + a.right) / 2.0;
    let centred = !is_name && !row.on_paper && !block.on_paper && (middle(row.area) - middle(block.area)).abs() < 0.5 * height;
    !after_name && gap > -0.5 * height && gap < 0.8 * height && (same_left || centred)
}

/// The name stands on the bubble's top edge, further left than the text: a
/// little, or a lot when there is a portrait between them. When OCR loses its
/// first letter it starts right over the text, and only the paper tells. Its
/// light letters and dark outline are never on paper themselves. Text that is not
/// on a bubble has no speaker: a row over it is a menu's heading, or narration.
fn names(name: &Block, block: &Block) -> bool {
    // A name has a capital; a row of only small letters is lower than its font.
    let height = block.height.max(name.height);
    let left = (block.area.left - name.area.left) / height;
    let gap = (block.area.top - name.area.bottom) / height;
    block.on_paper && !name.on_paper && name.rows == 1 && (-0.5..=5.5).contains(&left) && (-1.0..=1.0).contains(&gap) && name.area.top < block.area.top
}

fn around(a: Area, b: Area) -> Area {
    Area {
        left: a.left.min(b.left),
        top: a.top.min(b.top),
        right: a.right.max(b.right),
        bottom: a.bottom.max(b.bottom),
    }
}

/// Bubble paper is bright and even; the letters on it are a small dark part.
fn on_paper(picture: &Picture, area: Area) -> bool {
    let (width, height) = (picture.width() as usize, picture.height() as usize);
    // `as usize` turns a negative number into 0.
    let (left, right) = (area.left as usize, (area.right as usize).min(width));
    let (top, bottom) = (area.top as usize, (area.bottom as usize).min(height));
    if left >= right || top >= bottom {
        return false;
    }
    let mut counts = [0usize; 256];
    for y in top..bottom {
        for &grey in &picture.grey()[y * width + left..y * width + right] {
            counts[grey as usize] += 1;
        }
    }
    let all = (right - left) * (bottom - top);
    let at = |share: usize| {
        let mut seen = 0;
        counts.iter().position(|n| { seen += n; seen * 100 > all * share }).unwrap_or(255) as u8
    };
    let middle = at(50);
    middle >= PAPER && at(90) - middle <= PAPER_SPREAD
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A dark picture with bubble paper painted in the given boxes.
    fn picture(paper: &[(usize, usize, usize, usize)]) -> Picture {
        let mut grey = vec![20; 1920 * 1080];
        for &(left, top, right, bottom) in paper {
            for y in top..bottom {
                grey[y * 1920 + left..y * 1920 + right].fill(170);
            }
        }
        Picture::new(1920, 1080, grey).unwrap()
    }

    /// One OCR row, its words spread evenly over the box.
    fn row(left: f32, top: f32, right: f32, bottom: f32, text: &str) -> TextLine {
        let words: Vec<&str> = text.split(' ').collect();
        let each = (right - left + 10.0) / words.len() as f32;
        let word = |(n, text): (usize, &&str)| {
            let left = left + n as f32 * each;
            Word { text: text.to_string(), area: Area { left, top, right: left + each - 10.0, bottom } }
        };
        TextLine { words: words.iter().enumerate().map(word).collect() }
    }

    const LOW_PAPER: (usize, usize, usize, usize) = (250, 730, 1730, 950);
    const HIGH_PAPER: (usize, usize, usize, usize) = (475, 185, 1200, 370);

    fn low() -> Vec<TextLine> {
        vec![
            row(263.0, 694.0, 396.0, 723.0, "Cook"),
            row(285.0, 744.0, 1471.0, 790.0, "The soup is ready, so call everyone"),
            row(286.0, 798.0, 1353.0, 842.0, "to the long table."),
        ]
    }

    /// The name stands over the portrait, far to the left of the text.
    fn high() -> Vec<TextLine> {
        vec![row(491.0, 145.0, 639.0, 180.0, "Guard"), row(681.0, 195.0, 1164.0, 227.0, "I am not hungry.")]
    }

    #[test]
    fn two_rows_are_one_bubble() {
        let seen = group(&picture(&[LOW_PAPER]), low()[1..].to_vec());
        assert_eq!(seen.len(), 1);
        assert_eq!(seen[0].text, "The soup is ready, so call everyone to the long table.");
        assert_eq!(seen[0].speaker, None);
        assert_eq!((seen[0].area.top, seen[0].area.bottom), (744.0, 842.0));
    }

    #[test]
    fn a_second_row_of_only_small_letters_still_joins() {
        let rows = vec![row(285.0, 744.0, 1471.0, 790.0, "Bring me"), row(286.0, 811.0, 400.0, 831.0, "one more")];
        assert_eq!(group(&picture(&[LOW_PAPER]), rows).len(), 1);
    }

    /// OCR can lose the first letter or two of a row, as it does with names.
    #[test]
    fn a_row_that_lost_its_start_is_still_text() {
        for (first, second) in [(286.0, 330.0), (330.0, 286.0)] {
            let mut rows = low();
            rows[1] = row(first, 744.0, 1471.0, 790.0, "The soup is ready, so call everyone");
            rows[2] = row(second, 798.0, 1353.0, 842.0, "to the long table.");
            let seen = group(&picture(&[LOW_PAPER]), rows);
            assert_eq!(seen.len(), 1);
            assert_eq!(seen[0].speaker.as_deref(), Some("Cook"));
            assert_eq!(seen[0].text, "The soup is ready, so call everyone to the long table.");
        }
    }

    #[test]
    fn the_name_above_is_the_speaker() {
        let seen = group(&picture(&[LOW_PAPER]), low());
        assert_eq!(seen.len(), 1);
        assert_eq!(seen[0].speaker.as_deref(), Some("Cook"));
        assert_eq!(seen[0].area.top, 744.0);
    }

    /// Seen in a saved picture: OCR lost the first letter of the name, so what
    /// was left began right over the text.
    #[test]
    fn a_name_without_its_first_letter_is_not_part_of_the_text() {
        let rows = vec![row(287.0, 736.0, 368.0, 756.0, "ook"), row(288.0, 776.0, 459.0, 821.0, "I am hungry.")];
        let seen = group(&picture(&[(250, 748, 1730, 955)]), rows);
        assert_eq!(seen.len(), 1);
        assert_eq!(seen[0].text, "I am hungry.");
        assert_eq!(seen[0].speaker.as_deref(), Some("ook"));
    }

    #[test]
    fn the_name_over_a_portrait_is_the_speaker() {
        let seen = group(&picture(&[HIGH_PAPER]), high());
        assert_eq!(seen.len(), 1);
        assert_eq!(seen[0].speaker.as_deref(), Some("Guard"));
        assert_eq!(seen[0].text, "I am not hungry.");
    }

    #[test]
    fn two_bubbles_stay_apart() {
        let mut rows = low();
        rows.extend(high());
        let seen = group(&picture(&[LOW_PAPER, HIGH_PAPER]), rows);
        let speakers: Vec<_> = seen.iter().map(|b| b.speaker.as_deref()).collect();
        assert_eq!(speakers, [Some("Guard"), Some("Cook")]);
        assert!(seen.iter().all(|b| b.on_paper));
    }

    #[test]
    fn side_by_side_bubbles_are_split() {
        let mut one = row(300.0, 400.0, 700.0, 446.0, "Where is it?");
        one.words.extend(row(900.0, 400.0, 1300.0, 446.0, "Under the table.").words);
        let seen = group(&picture(&[]), vec![one]);
        let texts: Vec<_> = seen.iter().map(|b| b.text.as_str()).collect();
        assert_eq!(texts, ["Where is it?", "Under the table."]);
    }

    /// Narration stands on the scene itself, its rows centred.
    #[test]
    fn narration_has_no_speaker_and_its_centred_rows_are_one_text() {
        let rows = || vec![
            row(300.0, 470.0, 1620.0, 530.0, "It was the coldest winter that anyone could remember, a winter of"),
            row(560.0, 553.0, 1360.0, 612.0, "snow that buried the whole kitchen,"),
            row(700.0, 636.0, 1221.0, 694.0, "and nobody had soup."),
        ];
        let seen = group(&picture(&[]), rows());
        assert_eq!(seen.len(), 1);
        assert_eq!(seen[0].speaker, None);
        assert!(!seen[0].on_paper);
        assert!(seen[0].text.ends_with("a winter of snow that buried the whole kitchen, and nobody had soup."));
    }

    /// A name only counts on a speech bubble: a menu's heading is not one.
    #[test]
    fn nothing_off_the_paper_has_a_speaker() {
        let seen = group(&picture(&[]), low());
        assert!(seen.iter().all(|b| b.speaker.is_none()));
        assert_eq!(seen.len(), 2);
    }

    /// A line of the scene in the middle of the picture is no part of a bubble under it.
    #[test]
    fn centred_rows_join_only_off_the_paper() {
        let rows = vec![row(600.0, 660.0, 1330.0, 718.0, "The next day"), row(285.0, 744.0, 1645.0, 790.0, "The soup is ready, so call everyone")];
        assert_eq!(group(&picture(&[LOW_PAPER]), rows).len(), 2);
    }

    #[test]
    fn a_name_under_centred_text_is_still_the_speaker() {
        let mut rows = low();
        rows.push(row(250.0, 655.0, 410.0, 688.0, "Kitchen"));
        let seen = group(&picture(&[LOW_PAPER]), rows);
        assert_eq!(seen.iter().map(|b| b.speaker.as_deref()).collect::<Vec<_>>(), [None, Some("Cook")]);
    }

    #[test]
    fn button_hints_are_not_on_paper() {
        let hint = || vec![row(1640.0, 1035.0, 1760.0, 1060.0, "Fast forward")];
        assert!(!group(&picture(&[]), hint())[0].on_paper);
        assert!(group(&picture(&[(1600, 1000, 1800, 1080)]), hint())[0].on_paper);
    }

    #[test]
    fn a_busy_bright_scene_is_not_paper() {
        let grey = (0..1920 * 1080).map(|n| if n % 3 == 0 { 240 } else { 130 }).collect();
        let seen = group(&Picture::new(1920, 1080, grey).unwrap(), vec![row(300.0, 400.0, 700.0, 446.0, "Inn")]);
        assert!(!seen[0].on_paper);
    }

    #[test]
    fn nothing_read_gives_no_bubbles() {
        assert_eq!(group(&picture(&[]), vec![]), []);
        assert_eq!(group(&picture(&[]), vec![TextLine { words: vec![] }]), []);
    }

    #[test]
    fn an_area_outside_the_picture_does_not_crash() {
        let rows = vec![row(-10.0, -5.0, 2100.0, 40.0, "Too wide"), row(3000.0, 2000.0, 3100.0, 2040.0, "Away")];
        assert_eq!(group(&picture(&[]), rows).len(), 2);
    }
}
