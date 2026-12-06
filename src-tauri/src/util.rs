//! Small file helpers shared across modules.

use std::path::Path;

/// Writes `value` as pretty JSON to a sibling temp file and renames it over
/// `path`, so a crash never leaves half a file. Creates the parent folder.
pub fn write_atomic(path: &Path, value: &impl serde::Serialize) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let json = serde_json::to_string_pretty(value).map_err(std::io::Error::other)?;
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, json)?;
    std::fs::rename(&tmp, path)
}
