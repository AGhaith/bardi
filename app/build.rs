use std::{env, fs, path::{Path, PathBuf}, process::Command};

fn main() {
    // the panel uses the same fonts as the decks; one copy lives in the repo
    println!("cargo:rerun-if-changed=../engine/fonts");
    fs::create_dir_all("ui/fonts").expect("ui is writable");
    for file in fs::read_dir("../engine/fonts").expect("fonts are in the repo").flatten() {
        fs::copy(file.path(), Path::new("ui/fonts").join(file.file_name())).expect("fonts can be copied");
    }
    println!("cargo:rerun-if-changed=shell/src");
    println!("cargo:rerun-if-changed=shell/Cargo.lock");
    println!("cargo:rerun-if-changed=icons/masks");
    if env::var("CARGO_CFG_WINDOWS").is_ok() { icon_library() }
    tauri_build::build()
}

/// Builds shell/icon.dll, which tauri.windows.conf.json puts beside the app. It is a program of its own, so it is not a dependency.
fn icon_library() {
    let var = |name| env::var(name).unwrap_or_default();
    let (target, out) = (var("TARGET"), PathBuf::from(var("OUT_DIR")).join("shell"));
    let flags: Vec<String> = [var("CARGO_ENCODED_RUSTFLAGS"), "-Ctarget-feature=+crt-static".into()].into_iter().filter(|f| !f.is_empty()).collect(); // needs nothing installed
    let done = Command::new(var("CARGO")).args(["build", "--release", "--locked", "--manifest-path", "shell/Cargo.toml", "--target", &target, "--target-dir"]).arg(&out)
        .env("CARGO_ENCODED_RUSTFLAGS", flags.join("\x1f")).status().expect("cargo runs");
    assert!(done.success(), "the icon library did not build");
    fs::copy(out.join(target).join("release/icon.dll"), "shell/icon.dll").expect("the icon library can be copied");
}
