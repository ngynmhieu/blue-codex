//! Updates (ADR-0034): asks GitHub whether a newer version is out, downloads it and installs
//! it (two steps, ADR-0043). The updater plugin checks that the installer is signed with our key.

use serde::Serialize;
use std::sync::{Mutex, PoisonError};
use std::time::Duration;
use tauri::ipc::Channel;
use tauri::{AppHandle, State};
use tauri_plugin_updater::{Update, UpdaterExt};

const ASK_FOR_AT_MOST: Duration = Duration::from_secs(15);
/// The whole installer must come within this, however slow the line.
const DOWNLOAD_FOR_AT_MOST: Duration = Duration::from_secs(30 * 60);
/// A download that brings nothing for this long has lost its line, and fails.
const SILENT_FOR_AT_MOST: Duration = Duration::from_secs(60);

/// The version that the last check found, for `download_update`.
#[derive(Default)]
pub struct Found(Mutex<Option<Update>>);

impl Found {
    fn set(&self, update: Option<Update>) {
        *self.0.lock().unwrap_or_else(PoisonError::into_inner) = update;
    }
    fn get(&self) -> Option<Update> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner).clone()
    }
}

/// What was downloaded, waiting for `install_update`. Kept apart from `Found`, so a later
/// check never touches it.
#[derive(Default)]
pub struct Ready(Mutex<Option<(Update, Vec<u8>)>>);

#[derive(Serialize)]
pub struct NewVersion {
    version: String,
    /// Its part of CHANGELOG.md.
    notes: String,
}

/// The newer version, if there is one. A development build never has one.
#[tauri::command]
pub async fn check_update(app: AppHandle, found: State<'_, Found>) -> Result<Option<NewVersion>, String> {
    if cfg!(debug_assertions) {
        return Ok(None);
    }
    let updater = app
        .updater_builder()
        .timeout(ASK_FOR_AT_MOST)
        // The update that is found keeps this for its download.
        .configure_client(|client| client.read_timeout(SILENT_FOR_AT_MOST))
        .build()
        .map_err(|e| e.to_string())?;
    let update = updater.check().await.map_err(|e| e.to_string())?;
    let new = update.as_ref().map(|u| NewVersion { version: u.version.clone(), notes: u.body.clone().unwrap_or_default() });
    found.set(update);
    Ok(new)
}

/// Downloads the version that was found and checks its signature. `progress` gets whole percents.
#[tauri::command]
pub async fn download_update(found: State<'_, Found>, ready: State<'_, Ready>, progress: Channel<u8>) -> Result<(), String> {
    let mut update = found.get().ok_or("There is no new version.")?;
    // The plugin would give the download the few seconds that asking has.
    update.timeout = Some(DOWNLOAD_FOR_AT_MOST);
    let (mut have, mut told) = (0, None);
    let on_chunk = |more: usize, all: Option<u64>| {
        have += more as u64;
        let now = percent(have, all);
        if now != told {
            told = now;
            // The window may be gone; the download goes on.
            now.map(|p| progress.send(p).ok());
        }
    };
    let bytes = update.download(on_chunk, || {}).await.map_err(|e| e.to_string())?;
    *ready.0.lock().unwrap_or_else(PoisonError::into_inner) = Some((update, bytes));
    Ok(())
}

/// Starts the installer of what was downloaded, which closes the app and opens the new
/// version. It returns only when that fails.
#[tauri::command]
pub async fn install_update(ready: State<'_, Ready>) -> Result<(), String> {
    let ready = ready.0.lock().unwrap_or_else(PoisonError::into_inner);
    let (update, bytes) = ready.as_ref().ok_or("There is no new version.")?;
    update.install(bytes).map_err(|e| e.to_string())
}

/// None when the server did not say how much there is.
fn percent(have: u64, all: Option<u64>) -> Option<u8> {
    all.filter(|all| *all > 0).map(|all| (have.min(all) * 100 / all) as u8)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counts_whole_percents() {
        assert_eq!(percent(0, Some(300)), Some(0));
        assert_eq!(percent(299, Some(300)), Some(99));
        assert_eq!(percent(300, Some(300)), Some(100));
        assert_eq!(percent(400, Some(300)), Some(100));
        assert_eq!([percent(5, None), percent(5, Some(0))], [None, None]);
    }
}
