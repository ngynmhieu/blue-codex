//! A game's cover: a 240×320 light map (one byte per pixel) and the settings
//! it was made with, stored as `cover.bin` and `cover.json` in the game's
//! folder. The UI makes the map (dithering is done in the frontend); this
//! module only validates and stores it. Writes are atomic: both files are
//! written as `.tmp` first, then renamed over the old ones.

use super::{is_game_id, GameLibrary};
use serde::{Deserialize, Serialize};
use std::path::Path;

pub const COVER_W: usize = 240;
pub const COVER_H: usize = 320;
const COVER_BYTES: usize = COVER_W * COVER_H;

/// How the light map was made; kept so the editor can reopen it as left.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CoverSettings {
    pub version: u32,
    /// `"fine"` or `"bold"`.
    pub pixel: String,
    pub gold: f32,
    pub brightness: f32,
    pub contrast: f32,
    pub detail: f32,
}

impl CoverSettings {
    fn validate(&self) -> Result<(), String> {
        if self.version != 1 {
            return Err(format!("Unknown cover settings version {}; expected 1.", self.version));
        }
        if self.pixel != "fine" && self.pixel != "bold" {
            return Err(format!("The pixel size must be \"fine\" or \"bold\"; got \"{}\".", self.pixel));
        }
        let ranges = [("gold", self.gold, 0.0, 0.2), ("brightness", self.brightness, -0.5, 0.5), ("contrast", self.contrast, 0.5, 2.5), ("detail", self.detail, 0.0, 2.0)];
        for (name, v, lo, hi) in ranges {
            if !(lo..=hi).contains(&v) {
                return Err(format!("The cover's {name} must be between {lo} and {hi}; got {v}."));
            }
        }
        Ok(())
    }
}

impl GameLibrary {
    /// The folder of an existing game, or a sentence saying why not.
    pub fn game_dir(&self, id: &str) -> Result<std::path::PathBuf, String> {
        if !is_game_id(id) {
            return Err(format!("not a game id: {id}"));
        }
        let dir = self.dir.join(id);
        if !dir.join("game.json").is_file() {
            return Err(format!("There is no game \"{id}\". Put its folder at {}", dir.display()));
        }
        Ok(dir)
    }

    /// The settings of a valid cover; `None` when there is no cover, or
    /// either file is missing, unreadable or invalid, or the map is the
    /// wrong size.
    pub fn cover_settings(&self, id: &str) -> Option<CoverSettings> {
        if !is_game_id(id) {
            return None;
        }
        let dir = self.dir.join(id);
        let len = std::fs::metadata(dir.join("cover.bin")).ok()?.len();
        if len != COVER_BYTES as u64 {
            return None;
        }
        let settings: CoverSettings = serde_json::from_str(&std::fs::read_to_string(dir.join("cover.json")).ok()?).ok()?;
        settings.validate().ok()?;
        Some(settings)
    }

    /// The light map: 76,800 bytes, row by row.
    pub fn get_cover(&self, id: &str) -> Result<Vec<u8>, String> {
        let dir = self.game_dir(id)?;
        let data = std::fs::read(dir.join("cover.bin")).map_err(|e| format!("This game has no cover: {e}"))?;
        if data.len() != COVER_BYTES {
            return Err(format!("The stored cover is {} bytes; it should be {COVER_BYTES}.", data.len()));
        }
        Ok(data)
    }

    /// Validates, then writes both files; on any error nothing changes.
    pub fn set_cover(&self, id: &str, data: &[u8], settings: &CoverSettings) -> Result<(), String> {
        let dir = self.game_dir(id)?;
        if data.len() != COVER_BYTES {
            return Err(format!("The cover must be {COVER_W}×{COVER_H} ({COVER_BYTES} bytes); got {}.", data.len()));
        }
        settings.validate()?;
        let json = serde_json::to_string_pretty(settings).map_err(|e| format!("cannot write the cover settings: {e}"))?;
        let (bin_tmp, json_tmp) = (dir.join("cover.bin.tmp"), dir.join("cover.json.tmp"));
        let result = write(&bin_tmp, data)
            .and_then(|_| write(&json_tmp, json.as_bytes()))
            .and_then(|_| rename(&bin_tmp, &dir.join("cover.bin")))
            .and_then(|_| rename(&json_tmp, &dir.join("cover.json")));
        if result.is_err() {
            let _ = std::fs::remove_file(&bin_tmp);
            let _ = std::fs::remove_file(&json_tmp);
        }
        result
    }

    /// Deletes the cover; fine when there is none.
    pub fn remove_cover(&self, id: &str) -> Result<(), String> {
        let dir = self.game_dir(id)?;
        for name in ["cover.bin", "cover.json"] {
            match std::fs::remove_file(dir.join(name)) {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(e) => return Err(format!("cannot remove {name}: {e}")),
            }
        }
        Ok(())
    }
}

fn write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    std::fs::write(path, bytes).map_err(|e| format!("cannot write {}: {e}", path.display()))
}

fn rename(from: &Path, to: &Path) -> Result<(), String> {
    std::fs::rename(from, to).map_err(|e| format!("cannot replace {}: {e}", to.display()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn lib_with_game() -> (tempfile::TempDir, GameLibrary) {
        let tmp = tempfile::tempdir().unwrap();
        fs::create_dir_all(tmp.path().join("fft")).unwrap();
        fs::write(tmp.path().join("fft/game.json"), r#"{"title":"Final Fantasy Tactics"}"#).unwrap();
        let lib = GameLibrary::new(tmp.path().into());
        (tmp, lib)
    }

    fn settings() -> CoverSettings {
        CoverSettings { version: 1, pixel: "fine".into(), gold: 0.05, brightness: 0.1, contrast: 1.2, detail: 1.0 }
    }

    fn map() -> Vec<u8> {
        (0..COVER_BYTES).map(|i| (i % 256) as u8).collect()
    }

    #[test]
    fn set_then_get_round_trips_and_lists_with_settings() {
        let (_tmp, lib) = lib_with_game();
        assert_eq!(lib.cover_settings("fft"), None);
        lib.set_cover("fft", &map(), &settings()).unwrap();
        assert_eq!(lib.get_cover("fft").unwrap(), map());
        assert_eq!(lib.cover_settings("fft"), Some(settings()));
        assert_eq!(lib.list()[0].cover, Some(settings()));
        assert_eq!(lib.brief("fft").unwrap().cover, Some(settings()));
        assert!(!lib.dir().join("fft/cover.bin.tmp").exists() && !lib.dir().join("fft/cover.json.tmp").exists());
    }

    #[test]
    fn wrong_size_is_refused_with_a_sentence_and_writes_nothing() {
        let (_tmp, lib) = lib_with_game();
        let err = lib.set_cover("fft", &map()[..76_799], &settings()).unwrap_err();
        assert!(err.contains("76800") && err.contains("76799"), "{err}");
        assert!(!lib.dir().join("fft/cover.bin").exists() && !lib.dir().join("fft/cover.json").exists());
    }

    #[test]
    fn out_of_range_settings_are_refused() {
        let (_tmp, lib) = lib_with_game();
        let bad = [
            CoverSettings { gold: 0.5, ..settings() },
            CoverSettings { pixel: "huge".into(), ..settings() },
            CoverSettings { version: 2, ..settings() },
            CoverSettings { brightness: -0.6, ..settings() },
            CoverSettings { contrast: 0.4, ..settings() },
            CoverSettings { detail: f32::NAN, ..settings() },
        ];
        for s in &bad {
            assert!(lib.set_cover("fft", &map(), s).is_err(), "{s:?}");
        }
        assert!(!lib.dir().join("fft/cover.bin").exists());
    }

    #[test]
    fn unknown_game_or_bad_id_is_refused() {
        let (_tmp, lib) = lib_with_game();
        for id in ["../x", "missing"] {
            assert!(lib.set_cover(id, &map(), &settings()).is_err(), "{id}");
            assert!(lib.get_cover(id).is_err(), "{id}");
            assert!(lib.remove_cover(id).is_err(), "{id}");
        }
        assert!(lib.get_cover("fft").is_err());
    }

    #[test]
    fn broken_cover_json_or_short_bin_lists_the_game_with_no_cover() {
        let (_tmp, lib) = lib_with_game();
        lib.set_cover("fft", &map(), &settings()).unwrap();
        fs::write(lib.dir().join("fft/cover.json"), "{ nope").unwrap();
        assert_eq!(lib.list()[0].cover, None);
        assert_eq!(lib.list()[0].error, None);
        lib.set_cover("fft", &map(), &settings()).unwrap();
        fs::write(lib.dir().join("fft/cover.bin"), [0u8; 10]).unwrap();
        assert_eq!(lib.cover_settings("fft"), None);
        assert!(lib.get_cover("fft").is_err());
        fs::remove_file(lib.dir().join("fft/cover.json")).unwrap();
        assert_eq!(lib.brief("fft").unwrap().cover, None);
    }

    #[test]
    fn remove_cover_brings_back_none() {
        let (_tmp, lib) = lib_with_game();
        lib.remove_cover("fft").unwrap();
        lib.set_cover("fft", &map(), &settings()).unwrap();
        lib.remove_cover("fft").unwrap();
        assert_eq!(lib.cover_settings("fft"), None);
        assert!(!lib.dir().join("fft/cover.bin").exists());
    }
}
