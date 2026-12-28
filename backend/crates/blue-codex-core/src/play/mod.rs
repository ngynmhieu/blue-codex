//! Play: from the English text of the story, in a speech bubble or on the
//! scene, to its Vietnamese. This
//! module holds the script and the search; it knows nothing about the capture
//! card, OCR or the window. See backend/docs/modules/play.md.

pub mod bubbles;
pub mod find;
pub mod game_text;
pub mod key;
pub mod log;
mod narration;
pub mod reader;
pub mod script;
pub mod session;
pub mod translations;

pub use bubbles::{SeenBubble, group};
pub use find::{Answer, Bubble, Finder, Match};
pub use game_text::GameText;
pub use log::Log;
pub use reader::{Heard, HeardState, Mark, Reader, Reason, Shown, View};
pub use script::{Line, Script, Sentence};
pub use session::{MakeEngine, Reading, Session};
pub use translations::{HeroName, LoadReport, Subtitle, Translations, subtitle};
