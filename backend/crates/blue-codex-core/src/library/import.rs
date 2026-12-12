//! Importing a game: copies a folder holding a Brief into `games/<id>/`.

use super::{is_game_id, GameLibrary};
use std::path::Path;

impl GameLibrary {
    /// Copies a game folder into the library and returns the new game id (the
    /// folder's name). The copy goes to `games/.import-<id>` first and is
    /// renamed into place, so a failed import leaves no half-game behind. A
    /// folder that holds the games folder itself is refused (the copy would
    /// recurse into its own output).
    pub fn import(&self, source: &Path) -> Result<String, String> {
        self.import_using(source, copy_dir)
    }

    /// `import` with the copy step passed in, so a test can make it fail
    /// half-way.
    fn import_using(&self, source: &Path, copy: impl Fn(&Path, &Path) -> std::io::Result<()>) -> Result<String, String> {
        let name = source.file_name().and_then(|n| n.to_str()).unwrap_or("");
        if !is_game_id(name) {
            return Err(format!(
                "The folder name \"{name}\" can't be a game id. Rename the folder to lower-case letters, digits, - or _ (up to 64)."
            ));
        }
        if !source.join("game.json").is_file() {
            return Err("That folder has no game.json, so it is not a game folder.".into());
        }
        let target = self.dir.join(name);
        if target.exists() {
            return Err(format!("A game called \"{name}\" is already in your library."));
        }
        let io = |e: std::io::Error| format!("Could not copy the game: {e}");
        std::fs::create_dir_all(&self.dir).map_err(io)?;
        // Compare real paths (no `..`, links resolved): a source that holds the
        // games folder would be copied into itself, folder inside folder, forever.
        let real_source = std::fs::canonicalize(source).map_err(io)?;
        let real_dir = std::fs::canonicalize(&self.dir).map_err(io)?;
        if real_dir.starts_with(&real_source) {
            return Err(
                "That folder holds your library's own games folder, so it can't be copied in. Pick the game's own folder.".into(),
            );
        }
        let temp = self.dir.join(format!(".import-{name}"));
        // A leftover from a crashed import is cleared; a file in the way fails the create below.
        if temp.is_dir() {
            std::fs::remove_dir_all(&temp).map_err(io)?;
        }
        std::fs::create_dir(&temp).map_err(io)?;
        let done = copy(source, &temp).and_then(|()| std::fs::rename(&temp, &target));
        if let Err(e) = done {
            let _ = std::fs::remove_dir_all(&temp);
            return Err(io(e));
        }
        Ok(name.to_string())
    }
}

/// Copies files and folders recursively; symlinks are skipped.
fn copy_dir(from: &Path, to: &Path) -> std::io::Result<()> {
    for entry in std::fs::read_dir(from)? {
        let entry = entry?;
        let kind = entry.file_type()?;
        let dest = to.join(entry.file_name());
        if kind.is_dir() {
            std::fs::create_dir(&dest)?;
            copy_dir(&entry.path(), &dest)?;
        } else if kind.is_file() {
            std::fs::copy(entry.path(), &dest)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn write(dir: &Path, rel: &str, text: &str) {
        let p = dir.join(rel);
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, text).unwrap();
    }

    /// A temp area with a `src/` side (where sources live) and a `data/games` library.
    fn setup() -> (tempfile::TempDir, GameLibrary) {
        let tmp = tempfile::tempdir().unwrap();
        let lib = GameLibrary::new(tmp.path().join("data").join("games"));
        (tmp, lib)
    }

    fn entries(dir: &Path) -> Vec<String> {
        let Ok(rd) = fs::read_dir(dir) else { return vec![] };
        let mut v: Vec<String> = rd.map(|e| e.unwrap().file_name().into_string().unwrap()).collect();
        v.sort();
        v
    }

    #[test]
    fn imports_a_folder_with_game_json() {
        let (tmp, lib) = setup();
        let src = tmp.path().join("src");
        write(&src, "fft/game.json", r#"{"title":"Final Fantasy Tactics"}"#);
        write(&src, "fft/knowledge/terms.json", r#"{"terms":[]}"#);
        assert_eq!(lib.import(&src.join("fft")), Ok("fft".to_string()));
        assert!(lib.dir().join("fft/game.json").is_file());
        assert!(lib.dir().join("fft/knowledge/terms.json").is_file());
        assert_eq!(lib.list()[0].id, "fft");
        assert_eq!(entries(lib.dir()), vec!["fft"]);
    }

    #[test]
    fn refuses_a_folder_without_game_json() {
        let (tmp, lib) = setup();
        let src = tmp.path().join("src");
        write(&src, "fft/knowledge/terms.json", "{}");
        assert_eq!(lib.import(&src.join("fft")), Err("That folder has no game.json, so it is not a game folder.".to_string()));
        assert!(entries(lib.dir()).is_empty());
    }

    #[test]
    fn refuses_a_bad_folder_name() {
        let (tmp, lib) = setup();
        let src = tmp.path().join("src");
        write(&src, "My Game/game.json", "{}");
        let err = lib.import(&src.join("My Game")).unwrap_err();
        assert!(err.starts_with("The folder name \"My Game\" can't be a game id"), "{err}");
        assert!(entries(lib.dir()).is_empty());
    }

    #[test]
    fn refuses_an_existing_game() {
        let (tmp, lib) = setup();
        write(lib.dir(), "fft/game.json", r#"{"title":"Old"}"#);
        let src = tmp.path().join("src");
        write(&src, "fft/game.json", r#"{"title":"New"}"#);
        assert_eq!(lib.import(&src.join("fft")), Err("A game called \"fft\" is already in your library.".to_string()));
        assert_eq!(fs::read_to_string(lib.dir().join("fft/game.json")).unwrap(), r#"{"title":"Old"}"#);
    }

    #[test]
    fn refuses_a_folder_that_holds_the_library() {
        // Copying it would copy the games folder into itself, without end.
        let tmp = tempfile::tempdir().unwrap();
        let lib = GameLibrary::new(tmp.path().join("fft").join("data").join("games"));
        write(tmp.path(), "fft/game.json", "{}");
        assert_eq!(
            lib.import(&tmp.path().join("fft")),
            Err("That folder holds your library's own games folder, so it can't be copied in. Pick the game's own folder.".to_string())
        );
        assert!(entries(lib.dir()).is_empty(), "{:?}", entries(lib.dir()));
    }

    #[test]
    fn refuses_when_the_temp_folder_cannot_be_made() {
        let (tmp, lib) = setup();
        write(lib.dir(), ".import-fft", "in the way");
        let src = tmp.path().join("src");
        write(&src, "fft/game.json", "{}");
        let err = lib.import(&src.join("fft")).unwrap_err();
        assert!(err.starts_with("Could not copy the game: "), "{err}");
        assert!(!lib.dir().join("fft").exists());
    }

    #[test]
    fn removes_the_temp_folder_when_the_copy_fails_half_way() {
        let (tmp, lib) = setup();
        let src = tmp.path().join("src");
        write(&src, "fft/game.json", "{}");
        let failing = |_: &Path, to: &Path| {
            fs::write(to.join("game.json"), "half")?;
            Err(std::io::Error::other("disk full"))
        };
        let err = lib.import_using(&src.join("fft"), failing).unwrap_err();
        assert_eq!(err, "Could not copy the game: disk full");
        assert!(entries(lib.dir()).is_empty(), "{:?}", entries(lib.dir()));
    }
}
