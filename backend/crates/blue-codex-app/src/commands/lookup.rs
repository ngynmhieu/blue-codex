//! Tauri commands for looking up text outside the script: an area of the
//! picture in, its Vietnamese out.

use super::play::picture_from;
use crate::state::AppState;
use blue_codex_core::library::GameLibrary;
use blue_codex_core::lookup::{self, Answer, Kept, MODEL_NAME, Ollama, Words};
use blue_codex_core::ocr::{Area, WindowsOcr};
use std::path::PathBuf;
use std::sync::Arc;
use tauri::State;
use tauri::ipc::{InvokeBody, Request};

/// Translates an area. The body is the grey bytes of that part of the picture
/// with a little around it. Headers: its `width` and `height`; the area inside
/// it as `left`, `top`, `right`, `bottom`; and the `game`, empty for the fake
/// one. A newer call, or `cancel_lookup`, ends this one.
#[tauri::command(async)]
pub fn translate_area(state: State<'_, AppState>, request: Request<'_>) -> Result<Answer, String> {
    // First of all, so a cancel that comes right after this call still counts.
    let wanted = state.ask();
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("The picture must be sent as raw bytes.".into());
    };
    let header = |name: &str| request.headers().get(name).and_then(|v| v.to_str().ok());
    let picture = picture_from(header("width"), header("height"), bytes.clone())?;
    let area = area_from(header, picture.width(), picture.height())?;
    let (folder, words) = game(&state.library, header("game").unwrap_or_default())?;

    let texts = lookup::read(Arc::new(|| Ok(Box::new(WindowsOcr::new()?))), picture, area)?;
    let mut translator = state.translator();
    // Loaded in turn, so two calls never write over each other's answers.
    let mut kept = Kept::load(folder.as_deref());
    Ok(lookup::answer(texts, &words, &mut kept, &mut *translator, &wanted))
}

/// The answer is not wanted any more.
#[tauri::command(async)]
pub fn cancel_lookup(state: State<'_, AppState>) {
    drop(state.ask());
}

/// The model that translates, for Play's settings.
#[derive(serde::Serialize)]
pub struct ModelState {
    name: &'static str,
    /// Why it cannot translate now, as a sentence.
    problem: Option<String>,
}

#[tauri::command(async)]
pub fn translation_model() -> ModelState {
    ModelState { name: MODEL_NAME, problem: Ollama::check().err() }
}

/// The game's folder and words; the fake game has neither.
fn game(library: &GameLibrary, id: &str) -> Result<(Option<PathBuf>, Words), String> {
    if id.is_empty() {
        return Ok((None, Words::default()));
    }
    let dir = library.game_dir(id)?;
    let terms = library.brief(id).map(|brief| brief.terms).unwrap_or_default();
    let words = Words::load(&dir, &terms);
    Ok((Some(dir), words))
}

fn area_from<'a>(header: impl Fn(&str) -> Option<&'a str>, width: u32, height: u32) -> Result<Area, String> {
    let side = |name: &str| header(name).and_then(|v| v.parse::<f32>().ok()).ok_or("The picture came without its area.");
    let area = Area { left: side("left")?, top: side("top")?, right: side("right")?, bottom: side("bottom")? };
    let inside = area.left >= 0.0 && area.top >= 0.0 && area.right <= width as f32 && area.bottom <= height as f32;
    if inside && area.left < area.right && area.top < area.bottom { Ok(area) } else { Err("That area is not in the picture.".into()) }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn area(sides: [&'static str; 4]) -> Result<Area, String> {
        let named = |name: &str| ["left", "top", "right", "bottom"].iter().position(|n| *n == name).map(|n| sides[n]);
        area_from(named, 200, 100)
    }

    #[test]
    fn the_area_must_be_in_the_picture() {
        assert_eq!(area(["40", "40", "160.5", "60"]).unwrap().right, 160.5);
        for bad in [["-1", "0", "9", "9"], ["0", "0", "201", "9"], ["0", "0", "9", "101"], ["9", "0", "9", "9"], ["0", "9", "9", "0"], ["0", "0", "NaN", "9"], ["0", "0", "x", "9"]] {
            assert!(area(bad).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn the_words_come_from_the_list_and_the_brief() {
        let tmp = tempfile::tempdir().unwrap();
        let write = |file: &str, text: &str| {
            let path = tmp.path().join(file);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, text).unwrap();
        };
        write("fft/game.json", r#"{"title":"A game"}"#);
        write("fft/knowledge/terms.json", r#"{"terms":[{"en":"Ivory Hall","vi":"Điện Ngà"}]}"#);
        write("fft/translations/words.json", r#"[{"en":"Fire","vi":"Lửa"}]"#);
        let library = GameLibrary::new(tmp.path().into());
        let (folder, words) = game(&library, "fft").unwrap();
        assert_eq!(folder, Some(tmp.path().join("fft")));
        assert_eq!((words.whole("fire"), words.whole("Ivory Hall")), (Some("Lửa"), Some("Điện Ngà")));
        assert!(game(&library, "../fft").is_err());
        assert!(game(&library, "").unwrap().0.is_none());
    }
}
