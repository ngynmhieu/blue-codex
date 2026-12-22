//! Play: from the English text of a speech bubble to its Vietnamese. This
//! module holds the script and the search; it knows nothing about the capture
//! card, OCR or the window. See backend/docs/modules/play.md.

pub mod key;
pub mod script;

pub use script::{Line, Script, Sentence};
