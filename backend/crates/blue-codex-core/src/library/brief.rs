//! The shape of a game's Brief on disk (ADR-0019): `game.json` and
//! `knowledge/{characters,terms,summaries}.json`. Unknown keys (such as
//! `_about`) are ignored, and optional fields may be left out, so a Brief
//! written by hand or by a model loads as long as the required fields exist.

use super::cover::CoverSettings;
use serde::{Deserialize, Serialize};

/// `game.json`: what the game is and how to translate it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameInfo {
    /// The folder name; set by the loader, not read from the file.
    #[serde(default)]
    pub id: String,
    pub title: String,
    /// What the game is about, given to the translator with every line.
    #[serde(default)]
    pub card: String,
    /// Pronoun and tone rules for the translation.
    #[serde(default)]
    pub register: Option<String>,
    #[serde(default)]
    pub created: Option<String>,
    #[serde(default)]
    pub source_document: Option<String>,
    /// The hero's name in the script, for games that let the player change it.
    #[serde(default)]
    pub hero_name: Option<String>,
    /// Who wrote the Brief (a model or a person).
    #[serde(default)]
    pub brief_by: Option<String>,
}

/// One entry of the Cast.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Character {
    pub name: String,
    #[serde(default)]
    pub aliases: Vec<String>,
    #[serde(default)]
    pub description: String,
    /// What the story reveals about the character, each from a scene on.
    #[serde(default)]
    pub arc: Vec<ArcNote>,
    /// How this character addresses others, in Vietnamese.
    #[serde(default)]
    pub addresses: Vec<Address>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ArcNote {
    /// Scene id from which the note applies.
    pub since: String,
    pub note: String,
}

/// The words a character uses for themselves and for `to`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Address {
    pub to: String,
    /// Scene id from which this replaces the earlier entry for `to`; none
    /// means from the start.
    #[serde(default)]
    pub since: Option<String>,
    pub vi_self: String,
    pub vi_other: String,
    #[serde(default)]
    pub note: Option<String>,
}

/// One entry of the Glossary.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Term {
    pub en: String,
    pub vi: String,
    /// A grouping for reading only (order, title, idiom…).
    #[serde(default)]
    pub kind: Option<String>,
    #[serde(default)]
    pub note: Option<String>,
}

/// One chapter of the Story, its scenes in play order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Chapter {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub story_so_far: String,
    #[serde(default)]
    pub scenes: Vec<Scene>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Scene {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub summary: String,
}

/// A whole Brief as the UI shows it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Brief {
    pub game: GameInfo,
    pub characters: Vec<Character>,
    pub terms: Vec<Term>,
    pub chapters: Vec<Chapter>,
    /// The cover's settings; `None` when the game has no valid cover.
    pub cover: Option<CoverSettings>,
}

/// A game as the Library lists it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct GameSummary {
    pub id: String,
    pub title: String,
    pub characters: usize,
    pub terms: usize,
    pub scenes: usize,
    /// Set when the game's files could not be read; the counts are then 0.
    pub error: Option<String>,
    /// The cover's settings; `None` when the game has no valid cover.
    pub cover: Option<CoverSettings>,
}

// The files wrap their lists in an object, which leaves room for `_about`.
#[derive(Deserialize)]
pub(crate) struct CharactersFile {
    pub characters: Vec<Character>,
}

#[derive(Deserialize)]
pub(crate) struct TermsFile {
    pub terms: Vec<Term>,
}

#[derive(Deserialize)]
pub(crate) struct SummariesFile {
    pub chapters: Vec<Chapter>,
}
