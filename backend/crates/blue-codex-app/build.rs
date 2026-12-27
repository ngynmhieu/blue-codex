use std::{env, fs, path::Path};

fn main() {
    if env::var_os("CARGO_FEATURE_SETUP").is_some() {
        pack_installer();
    }
    tauri_build::build()
}

/// Puts the installer where the setup program includes it. Without one (tests, clippy) the
/// setup still compiles, and says that it has nothing to install.
fn pack_installer() {
    println!("cargo:rerun-if-env-changed=BLUE_CODEX_INSTALLER");
    let to = Path::new(&env::var_os("OUT_DIR").expect("cargo sets OUT_DIR")).join("installer.exe");
    match env::var_os("BLUE_CODEX_INSTALLER") {
        Some(from) => {
            println!("cargo:rerun-if-changed={}", Path::new(&from).display());
            fs::copy(&from, to).expect("BLUE_CODEX_INSTALLER is not a file that can be read");
        }
        None => fs::write(to, []).expect("OUT_DIR can be written"),
    }
}
