//! The setup program (ADR-0035): one window in the app's own look that installs Blue Codex.
//! The work is done by the standard installer that Tauri made. It is inside this program and
//! runs silently. The screen is the frontend's `/setup`.
#![windows_subsystem = "windows"]

use std::path::PathBuf;
use std::process::Command;
use tauri::{AppHandle, WebviewUrl, WebviewWindowBuilder};

/// Put there by build.rs; empty when the setup was not built for a release.
static INSTALLER: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/installer.exe"));
const APP_EXE: &str = "blue-codex-app.exe";

fn main() {
    // Without WebView2 there is no window to draw in. The installer has plain windows of
    // its own, and it installs WebView2 too.
    if tauri::webview_version().is_err() {
        let _ = run_installer(&[]);
        return;
    }
    let mut context = tauri::generate_context!();
    context.config_mut().app.windows.clear();
    tauri::Builder::default()
        .setup(|app| {
            // Its own browser folder: the app, which opens next, keeps the usual one.
            let browser = std::env::temp_dir().join("blue-codex-setup");
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("setup".into()))
                .title("Blue Codex")
                .inner_size(760.0, 480.0)
                .resizable(false)
                .maximizable(false)
                .decorations(false)
                .center()
                .data_directory(browser)
                .build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![install, open_app])
        .run(context)
        .expect("error while running the setup");
}

/// Installs the app for this Windows user, over an older one if there is one.
#[tauri::command(async)]
fn install() -> Result<(), String> {
    run_installer(&["/S"])
}

/// Starts the installed app and ends the setup.
#[tauri::command(async)]
fn open_app(app: AppHandle) -> Result<(), String> {
    let exe = installed(&app.package_info().name).ok_or("Blue Codex is installed, but Windows does not say where. Open it from the Start menu.")?;
    Command::new(&exe).spawn().map_err(|e| format!("Could not open {}: {e}", exe.display()))?;
    app.exit(0);
    Ok(())
}

fn run_installer(args: &[&str]) -> Result<(), String> {
    if INSTALLER.is_empty() {
        return Err("This setup was built without the app inside it.".into());
    }
    let failed = |e: std::io::Error| format!("Could not start the installer: {e}");
    let folder = tempfile::tempdir().map_err(failed)?;
    let exe = folder.path().join("blue-codex-installer.exe");
    std::fs::write(&exe, INSTALLER).map_err(failed)?;
    let end = Command::new(&exe).args(args).status().map_err(failed)?;
    match end.code() {
        Some(0) => Ok(()),
        code => Err(format!("The installer stopped before it was done (code {}).", code.unwrap_or(-1))),
    }
}

/// Where the installer put the app: it tells Windows, for the list of installed apps.
fn installed(product: &str) -> Option<PathBuf> {
    let key = format!(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\{product}");
    let folder = windows_registry::CURRENT_USER.open(key).ok()?.get_string("InstallLocation").ok()?;
    let exe = exe_in(&folder);
    exe.is_file().then_some(exe)
}

/// The installer writes the folder in quotes.
fn exe_in(folder: &str) -> PathBuf {
    PathBuf::from(folder.trim_matches('"')).join(APP_EXE)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_app_in_a_quoted_folder() {
        assert_eq!(exe_in(r#""C:\Apps\Blue Codex""#), PathBuf::from(r"C:\Apps\Blue Codex\blue-codex-app.exe"));
        assert_eq!(exe_in(r"C:\Apps"), PathBuf::from(r"C:\Apps\blue-codex-app.exe"));
    }

    #[test]
    fn a_setup_without_the_app_says_so() {
        assert!(run_installer(&["/S"]).unwrap_err().contains("without the app"));
        assert_eq!(installed("No Such App 123"), None);
    }
}
