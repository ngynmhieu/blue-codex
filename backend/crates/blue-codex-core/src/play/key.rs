//! Text as the search compares it: lower-case letters and digits only, so
//! spaces, punctuation and quote marks that OCR gets wrong do not count.

pub fn key(text: &str) -> String {
    text.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect()
}

/// A speaker's name without a "(1)" the game does not show.
pub fn speaker_key(name: &str) -> String {
    key(name.split('(').next().unwrap_or(name))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_only_letters_and_digits() {
        assert_eq!(key("Halt!  Who goes, there?"), "haltwhogoesthere");
        assert_eq!(key("Don’t — stop"), key("Don't-stop"));
        assert_eq!(key("Year 12"), "year12");
        assert_eq!(key(" ... "), "");
    }

    #[test]
    fn speaker_numbers_do_not_matter() {
        assert_eq!(speaker_key("Guard (1)"), speaker_key("guard"));
        assert_ne!(speaker_key("Guard"), speaker_key("Cook"));
    }
}
