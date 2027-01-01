//! Puts the words Windows read back into texts: a name, or the rows of one
//! paragraph. It decides what is translated together.

use super::words::menu;
use crate::ocr::{Area, TextLine, Word};

/// A wider gap between words, in row heights, starts another column.
const COLUMN_GAP: f32 = 1.5;
/// A name in a list is shorter than this many words.
const ROW_OF_A_PARAGRAPH: usize = 6;
/// Such a row nearly fills its paragraph's width.
const FULL: f32 = 0.85;
const HEADING_WORDS: usize = 5;
/// Fewer words above a number are a name in a list.
const NAME_WORDS: usize = 4;

/// Parts of a capital letter's height: of a letter such as "o", and what hangs
/// under the line in "p".
const LOW_LETTER: f32 = 0.7;
const UNDER_THE_LINE: f32 = 0.28;

/// One text to translate.
#[derive(Debug, Clone, PartialEq)]
pub struct Text {
    pub en: String,
    pub area: Area,
    pub rows: u32,
    /// A name that stands over a description.
    pub heading: bool,
    /// How high its capital letters are, so the Vietnamese can be as large.
    pub capital: f32,
}

struct Row {
    en: String,
    area: Area,
    /// What each word says about the height of a capital letter.
    capitals: Vec<f32>,
}

/// The texts inside `area`, top to bottom, then left to right.
pub fn texts(lines: Vec<TextLine>, area: Area) -> Vec<Text> {
    let mut rows: Vec<Row> = lines.into_iter().flat_map(|line| split(line, area)).collect();
    rows.sort_by(|a, b| a.area.top.total_cmp(&b.area.top).then(a.area.left.total_cmp(&b.area.left)));
    let mut all: Vec<Vec<Row>> = Vec::new();
    for row in rows {
        match all.iter_mut().find(|text| goes_on(text, &row)) {
            Some(text) => text.push(row),
            None => all.push(vec![row]),
        }
    }
    let mut texts: Vec<Text> = all.into_iter().map(join).filter(|text| says_something(&text.en)).collect();
    for n in 0..texts.len() {
        let name = &texts[n];
        let short = name.rows == 1 && words(&name.en) <= HEADING_WORDS && !ended(&name.en);
        let under = texts[n + 1..].iter().find(|text| overlap(text.area, name.area) && text.area.top > name.area.top);
        texts[n].heading = short && under.is_some_and(|text| text.rows > 1 || sentence(&text.en));
    }
    texts
}

/// The words with their middle inside the area, cut where a wide gap is.
fn split(line: TextLine, inside: Area) -> Vec<Row> {
    let height = line.words.iter().map(|w| w.area.bottom - w.area.top).fold(0.0, f32::max);
    let mut rows: Vec<Row> = Vec::new();
    for Word { text, area } in line.words {
        let (x, y) = (middle(area), (area.top + area.bottom) / 2.0);
        if x < inside.left || x > inside.right || y < inside.top || y > inside.bottom {
            continue;
        }
        match rows.last_mut() {
            Some(row) if area.left - row.area.right <= COLUMN_GAP * height => {
                row.area = row.area.around(area);
                row.en = format!("{} {text}", row.en);
                row.capitals.push(capital(&text, area));
            }
            _ => rows.push(Row { capitals: vec![capital(&text, area)], en: text, area }),
        }
    }
    rows
}

/// The row is the next one of this text, and not a text of its own.
fn goes_on(text: &[Row], row: &Row) -> bool {
    let last = &text[text.len() - 1];
    let (a, b) = (last.area, row.area);
    let (tall, other) = (a.bottom - a.top, b.bottom - b.top);
    let height = tall.max(other);
    let gap = b.top - a.bottom;
    let near = (-0.5 * height..=0.9 * height).contains(&gap) && (tall - other).abs() < 0.45 * height;
    let edges = [a.left - b.left, middle(a) - middle(b), a.right - b.right];
    let lined_up = edges.iter().any(|shift| shift.abs() < height);
    if !near || !lined_up || ended(&last.en) {
        return false;
    }
    // A number goes on with a sentence, but not with a name: "3 Ethers" is an item.
    let small = match row.en.chars().find(|c| c.is_alphanumeric()) {
        Some(c) if c.is_numeric() => words(&last.en) >= NAME_WORDS,
        first => first.is_some_and(|c| !c.is_uppercase()),
    };
    let widest = text.iter().chain([row]).map(|r| r.area.right - r.area.left).fold(0.0, f32::max);
    small || (words(&last.en) >= ROW_OF_A_PARAGRAPH && a.right - a.left >= FULL * widest)
}

fn join(rows: Vec<Row>) -> Text {
    let area = rows.iter().skip(1).fold(rows[0].area, |area, row| area.around(row.area));
    let en = rows.iter().map(|row| row.en.as_str()).collect::<Vec<_>>().join(" ");
    let mut capitals: Vec<f32> = rows.iter().flat_map(|row| row.capitals.iter().copied()).collect();
    capitals.sort_by(f32::total_cmp);
    Text { en, area, rows: rows.len() as u32, heading: false, capital: capitals[capitals.len() / 2] }
}

/// The height of a capital letter beside this word. A word's box fits its own
/// letters: "on" is lower than "On", and "Up" reaches under the line.
fn capital(word: &str, area: Area) -> f32 {
    let over = if word.chars().all(|c| "acegmnopqrsuvwxyz.,-".contains(c)) { LOW_LETTER } else { 1.0 };
    let under = if word.contains(['g', 'j', 'p', 'q', 'y', 'Q']) { UNDER_THE_LINE } else { 0.0 };
    (area.bottom - area.top) / (over + under)
}

/// Not a number, a short mark like "HP" or "Lv. 6", or a picture read as letters:
/// the model only makes things up for those. The short words of menus, such as
/// "OK", are known without it.
fn says_something(text: &str) -> bool {
    if menu(text).is_some() {
        return true;
    }
    let word = text.split(|c: char| !c.is_alphabetic()).any(|word| word.chars().count() >= 3);
    word && text.chars().filter(|c| c.is_alphabetic()).count() > text.chars().filter(|c| c.is_numeric()).count()
}

fn words(text: &str) -> usize {
    text.split_whitespace().count()
}

fn sentence(text: &str) -> bool {
    text.trim_end_matches(['"', '\'', ')', '”', '’']).ends_with(['.', '!', '?'])
}

fn ended(text: &str) -> bool {
    sentence(text) || text.ends_with([':', '…'])
}

fn middle(area: Area) -> f32 {
    (area.left + area.right) / 2.0
}

/// One stands over the other, at least in part.
fn overlap(a: Area, b: Area) -> bool {
    a.left < b.right && b.left < a.right
}

#[cfg(test)]
pub(super) mod tests {
    use super::*;

    const ALL: Area = Area { left: 0.0, top: 0.0, right: 1920.0, bottom: 1080.0 };

    /// A row of words 30 px tall, 15 px a letter.
    pub fn row(text: &str, left: f32, top: f32) -> TextLine {
        let mut x = left;
        let words = text.split(' ').map(|word| {
            let right = x + 15.0 * word.chars().count() as f32;
            let area = Area { left: x, top, right, bottom: top + 30.0 };
            x = right + 15.0;
            Word { text: word.into(), area }
        });
        TextLine { words: words.collect() }
    }

    fn right(text: &str, edge: f32, top: f32) -> TextLine {
        row(text, edge - 15.0 * text.chars().count() as f32, top)
    }

    fn english(lines: Vec<TextLine>) -> Vec<String> {
        texts(lines, ALL).into_iter().map(|t| t.en).collect()
    }

    fn under(rows: &[&str]) -> Vec<TextLine> {
        rows.iter().enumerate().map(|(n, text)| row(text, 100.0, 100.0 + 45.0 * n as f32)).collect()
    }

    #[test]
    fn a_word_belongs_to_the_area_by_its_middle() {
        let area = Area { left: 100.0, top: 90.0, right: 210.0, bottom: 200.0 };
        // "Heal" ends at 160; "ally" goes from 175 to 235, its middle is 205; "now" is outside.
        let read = texts(vec![row("Heal ally now", 100.0, 100.0), row("Below", 100.0, 300.0)], area);
        assert_eq!(read.len(), 1);
        assert_eq!(read[0].en, "Heal ally");
    }

    #[test]
    fn two_columns_are_two_texts() {
        let mut line = row("Attack", 100.0, 100.0);
        line.words.extend(row("Defend", 400.0, 100.0).words);
        assert_eq!(english(vec![line]), ["Attack", "Defend"]);
    }

    #[test]
    fn the_rows_of_a_paragraph_are_one_text() {
        let rows = ["Strikes every enemy around the", "Knight and lowers their defence for", "three turns."];
        let read = texts(under(&rows[..2]), ALL);
        assert_eq!((read.len(), read[0].rows), (2, 1), "five words and a capital: not sure, so two texts");
        let rows = ["Strikes every enemy that stands around the", "Knight and lowers their defence for the next", "three turns."];
        let read = texts(under(&rows), ALL);
        assert_eq!((read.len(), read[0].rows, read[0].heading), (1, 3, false));
        assert!(read[0].en.ends_with("the next three turns."));
    }

    #[test]
    fn a_list_of_names_stays_a_list() {
        for names in [
            &["Potion", "Hi-Potion", "Phoenix Down"][..],
            &["Iron Ring", "Boots of the Old Wind", "Ash Cloak"][..],
            &["Ash Cloak", "Boots of the Wind"][..],
            &["Potion", "3 Ethers", "12 Phoenix Down"][..],
        ] {
            assert_eq!(english(under(names)), names);
        }
    }

    #[test]
    fn a_name_over_a_description_is_a_heading() {
        for rows in [&["Moon Ring", "Adds speed."][..], &["Moon Ring", "Adds some speed and", "a little luck"][..]] {
            let read = texts(under(rows), ALL);
            assert_eq!(read.iter().map(|t| t.heading).collect::<Vec<_>>(), [true, false], "{rows:?}");
        }
        assert!(texts(under(&["Potion", "Ether"]), ALL).iter().all(|t| !t.heading));
    }

    #[test]
    fn a_menu_set_to_the_right_works_too() {
        let read = texts(vec![right("Meadow", 900.0, 100.0), right("Ground with short grass.", 900.0, 145.0)], ALL);
        assert_eq!(read.iter().map(|t| t.en.as_str()).collect::<Vec<_>>(), ["Meadow", "Ground with short grass."]);
        assert!(read[0].heading);
    }

    #[test]
    fn the_height_of_a_capital_comes_from_the_letters_of_each_word() {
        let high = |text: &str| texts(vec![row(text, 100.0, 100.0)], ALL)[0].capital.round();
        assert_eq!([high("Fire"), high("Spear"), high("common"), high("group")], [30.0, 23.0, 43.0, 31.0]);
        assert_eq!(high("The Oil Flask of common"), 30.0, "the middle of its words");
    }

    #[test]
    fn short_menu_words_are_kept() {
        assert_eq!(english(vec![row("B Back", 100.0, 100.0), row("0 0K", 600.0, 100.0), row("ON", 1100.0, 100.0)]), ["B Back", "0 0K", "ON"]);
    }

    #[test]
    fn numbers_alone_are_left_out_but_not_from_a_sentence() {
        assert_eq!(english(under(&["Raises the damage dealt by", "30%."])), ["Raises the damage dealt by 30%."]);
        let marks = ["194/194", "HP", "Lv. 6", "e •3 •c", "EXP 34 33/33"].iter().enumerate();
        let mut lines: Vec<TextLine> = marks.map(|(n, mark)| row(mark, 100.0, 100.0 + 100.0 * n as f32)).collect();
        lines.push(row("Speed", 100.0, 900.0));
        assert_eq!(english(lines), ["Speed"]);
    }

    #[test]
    fn a_sentence_that_ends_with_its_row_ends_the_text() {
        let read = texts(under(&["Deals fire damage to one foe.", "It may also burn them."]), ALL);
        assert_eq!(read.len(), 2);
        assert!(read.iter().all(|t| !t.heading));
    }

    #[test]
    fn far_rows_are_not_one_text() {
        assert_eq!(english(vec![row("gives some", 100.0, 100.0), row("speed", 100.0, 200.0)]).len(), 2);
    }
}
