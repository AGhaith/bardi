use std::{fs, path::Path};

fn main() {
    // the panel uses the same fonts as the decks; one copy lives in the repo
    println!("cargo:rerun-if-changed=../engine/fonts");
    fs::create_dir_all("ui/fonts").expect("ui is writable");
    for file in fs::read_dir("../engine/fonts").expect("fonts are in the repo").flatten() {
        fs::copy(file.path(), Path::new("ui/fonts").join(file.file_name())).expect("fonts can be copied");
    }
    tauri_build::build()
}
