//! The folder with the user's decks (~/Bardi) and the files they share.
use crate::{server, Library};
use std::{fs, io, path::{Path, PathBuf}, time::UNIX_EPOCH};
use tauri::{Manager, State};

/// Belongs to the user: written once, never updated by the app.
fn is_users(path: &Path) -> bool {
    path == Path::new("decks/list.js") || (path.starts_with("decks") && path.extension().is_some_and(|e| e == "html"))
}

fn walk(dir: &Path, base: &Path, out: &mut Vec<PathBuf>) -> io::Result<()> {
    for entry in fs::read_dir(dir)? {
        let path = entry?.path();
        if path.file_name().is_some_and(|n| n.to_string_lossy().starts_with('.')) { continue }
        if path.is_dir() { walk(&path, base, out)? } else { out.push(path.strip_prefix(base).unwrap_or(&path).to_path_buf()) }
    }
    Ok(())
}

/// First start: copy everything. Later: bring the shared files up to date, keeping a copy of any the user changed.
pub fn prepare(from: &Path, to: &Path) -> io::Result<()> {
    let first = !to.join("decks/list.js").exists();
    let mut files = Vec::new();
    walk(from, from, &mut files)?;
    for file in files {
        let (source, target) = (from.join(&file), to.join(&file));
        if target.exists() {
            if is_users(&file) { continue }
            let (new, old) = (fs::read(&source)?, fs::read(&target)?);
            if new == old { continue }
            let kept = to.join("replaced-by-update").join(&file);
            fs::create_dir_all(kept.parent().unwrap_or(to))?;
            fs::write(kept, old)?;
        } else if is_users(&file) && !first {
            continue; // a sample deck the user deleted stays deleted
        }
        fs::create_dir_all(target.parent().unwrap_or(to))?;
        fs::copy(source, target)?;
    }
    Ok(())
}

/// What a backup covers: decks, the list and pictures. Everything else comes with the app.
fn backed_up(path: &str) -> bool {
    let parts: Vec<_> = path.split('/').collect();
    let plain = |n: &str| !n.is_empty() && !n.starts_with('.') && !n.contains(['\\', ':', '\0']);
    match parts[..] {
        ["decks", "list.js"] => true,
        ["decks", name] => plain(name) && name.ends_with(".html"),
        ["decks", "img", name] => plain(name) && [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"].iter().any(|e| name.to_lowercase().ends_with(e)),
        _ => false,
    }
}

fn text(error: impl std::fmt::Display) -> String {
    error.to_string()
}

#[tauri::command(async)]
pub fn list_files(library: State<Library>) -> Result<serde_json::Value, String> {
    let mut files = Vec::new();
    walk(&library.0.join("decks"), &library.0, &mut files).map_err(text)?;
    let mut out = Vec::new();
    for file in files {
        let path = file.to_string_lossy().replace('\\', "/");
        if !backed_up(&path) { continue }
        let meta = fs::metadata(library.0.join(&file)).map_err(text)?;
        let time = meta.modified().map_err(text)?.duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos();
        out.push(serde_json::json!({ "path": path, "stamp": format!("{time:x}-{:x}", meta.len()), "size": meta.len() }));
    }
    Ok(out.into())
}

#[tauri::command(async)]
pub fn read_file(library: State<Library>, path: String) -> Result<tauri::ipc::Response, String> {
    if !backed_up(&path) { return Err("Not a deck file".into()) }
    fs::read(library.0.join(path)).map(tauri::ipc::Response::new).map_err(text)
}

#[tauri::command(async)]
pub fn write_file(library: State<Library>, request: tauri::ipc::Request) -> Result<(), String> {
    let path = request.headers().get("path").and_then(|p| server::decode(p.to_str().ok()?)).ok_or("No path")?;
    let tauri::ipc::InvokeBody::Raw(body) = request.body() else { return Err("No content".into()) };
    if !backed_up(&path) { return Err("Not a deck file".into()) }
    let file = library.0.join(path);
    fs::create_dir_all(file.parent().unwrap_or(&library.0)).map_err(text)?;
    server::save(&file, body).map_err(text)
}

/// Puts a picture in Downloads under a name that is still free, and returns that name.
#[tauri::command(async)]
pub fn save_picture(app: tauri::AppHandle, request: tauri::ipc::Request) -> Result<String, String> {
    let name = request.headers().get("name").and_then(|p| server::decode(p.to_str().ok()?)).ok_or("No name")?;
    let tauri::ipc::InvokeBody::Raw(body) = request.body() else { return Err("No picture".into()) };
    if !body.starts_with(b"\x89PNG") { return Err("Not a picture".into()) }
    new_picture(&app.path().download_dir().map_err(text)?, &name, body).map_err(text)
}

fn new_picture(dir: &Path, name: &str, body: &[u8]) -> io::Result<String> {
    let plain: String = name.chars().map(|c| if c.is_alphanumeric() || " -_".contains(c) { c } else { '-' }).take(80).collect();
    for n in 1..1000 {
        let file = if n == 1 { format!("{plain} code.png") } else { format!("{plain} code {n}.png") };
        match fs::OpenOptions::new().write(true).create_new(true).open(dir.join(&file)) {
            Ok(mut to) => return io::Write::write_all(&mut to, body).map(|_| file),
            Err(why) if why.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(why) => return Err(why),
        }
    }
    Err(io::Error::other("Too many codes with that name in Downloads."))
}

const KEPT: usize = 30;

/// Copies the decks and the list as they are now, so a chat message can be undone. Returns the copy's name.
fn keep(root: &Path) -> io::Result<String> {
    let history = root.join(".history");
    fs::create_dir_all(&history)?;
    let mut old: Vec<u64> = fs::read_dir(&history)?.flatten().filter_map(|e| e.file_name().to_str()?.parse().ok()).collect();
    old.sort_unstable();
    let name = old.last().map_or(1, |n| n + 1);
    let to = history.join(name.to_string()).join("decks");
    fs::create_dir_all(&to)?;
    for entry in fs::read_dir(root.join("decks"))?.flatten() {
        let file = entry.file_name();
        if is_users(&Path::new("decks").join(&file)) { fs::copy(entry.path(), to.join(&file))?; }
    }
    for n in old.iter().rev().skip(KEPT - 1) { fs::remove_dir_all(history.join(n.to_string()))?; }
    Ok(name.to_string())
}

/// Puts files back the way copy `name` has them; one that was not there yet is taken away.
/// Everything is copied first, so the returned name undoes this too.
fn put_back(root: &Path, name: &str, files: &[String]) -> io::Result<String> {
    let from = root.join(".history").join(name);
    if name.is_empty() || !name.bytes().all(|b| b.is_ascii_digit()) || !from.is_dir() || files.iter().any(|f| !backed_up(f) || !is_users(Path::new(f))) {
        return Err(io::Error::other("That version is no longer kept."));
    }
    let bodies: Vec<_> = files.iter().map(|f| fs::read(from.join(f)).ok()).collect(); // before `keep` clears the oldest
    let now = keep(root)?;
    for (file, body) in files.iter().zip(bodies) {
        let target = root.join(file);
        match body {
            Some(body) => server::save(&target, &body)?,
            None if target.exists() => fs::remove_file(target)?,
            None => {}
        }
    }
    Ok(now)
}

#[tauri::command(async)]
pub fn keep_version(library: State<Library>) -> Result<String, String> { keep(&library.0).map_err(text) }

#[tauri::command(async)]
pub fn restore_version(library: State<Library>, version: String, files: Vec<String>) -> Result<String, String> {
    put_back(&library.0, &version, &files).map_err(text)
}

#[tauri::command]
pub fn open_folder(library: State<Library>) -> Result<(), String> {
    let program = if cfg!(target_os = "macos") { "open" } else if cfg!(windows) { "explorer" } else { "xdg-open" };
    std::process::Command::new(program).arg(&library.0).spawn().map(|_| ()).map_err(text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn backup_stays_inside_the_decks_folder() {
        for ok in ["decks/list.js", "decks/coffee.html", "decks/img/a.PNG"] { assert!(backed_up(ok), "{ok}") }
        for no in ["decks/kit.js", "index.html", "../x.html", "decks/../x.html", "decks/..\\x.html", "decks/img/../../a.png", "decks/C:x.html", "/decks/a.html", "decks/.a.html"] {
            assert!(!backed_up(no), "{no}");
        }
    }

    #[test]
    fn a_picture_never_replaces_a_file_or_leaves_the_folder() {
        let dir = std::env::temp_dir().join(format!("bardi-picture-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        assert_eq!(new_picture(&dir, "my deck", b"a").unwrap(), "my deck code.png");
        assert_eq!(new_picture(&dir, "my deck", b"b").unwrap(), "my deck code 2.png");
        assert_eq!(fs::read(dir.join("my deck code.png")).unwrap(), b"a");
        assert_eq!(new_picture(&dir, "../../x", b"c").unwrap(), "------x code.png");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_message_can_be_undone_and_redone() {
        let root = std::env::temp_dir().join(format!("bardi-history-{}", std::process::id()));
        fs::create_dir_all(root.join("decks")).unwrap();
        let (a, b) = (root.join("decks/a.html"), root.join("decks/b.html"));
        fs::write(&a, "before").unwrap();
        let point = keep(&root).unwrap();
        fs::write(&a, "after").unwrap();
        fs::write(&b, "new deck").unwrap();
        let files = ["decks/a.html".to_string(), "decks/b.html".to_string()];
        let redo = put_back(&root, &point, &files).unwrap();
        assert_eq!(fs::read_to_string(&a).unwrap(), "before");
        assert!(!b.exists());
        put_back(&root, &redo, &files).unwrap();
        assert_eq!(fs::read_to_string(&a).unwrap(), "after");
        assert_eq!(fs::read_to_string(&b).unwrap(), "new deck");
        for (name, file) in [("../x", "decks/a.html"), ("99", "decks/a.html"), (&point, "decks/kit.js"), (&point, "../a.html")] {
            assert!(put_back(&root, name, &[file.to_string()]).is_err(), "{name} {file}");
        }
        for _ in 0..40 { keep(&root).unwrap(); }
        assert_eq!(fs::read_dir(root.join(".history")).unwrap().count(), KEPT);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn updates_keep_the_users_work() {
        let base = std::env::temp_dir().join(format!("bardi-library-{}", std::process::id()));
        let (from, to) = (base.join("from"), base.join("to"));
        fs::create_dir_all(from.join("decks")).unwrap();
        for (name, body) in [("decks/list.js", "list"), ("decks/a.html", "a"), ("decks/b.html", "b"), ("decks/kit.js", "v1")] {
            fs::write(from.join(name), body).unwrap();
        }
        prepare(&from, &to).unwrap();
        fs::write(to.join("decks/a.html"), "mine").unwrap();
        fs::write(to.join("decks/kit.js"), "tweaked").unwrap();
        fs::remove_file(to.join("decks/b.html")).unwrap();
        fs::write(from.join("decks/kit.js"), "v2").unwrap();
        prepare(&from, &to).unwrap();
        let read = |p: &str| fs::read_to_string(to.join(p)).unwrap();
        assert_eq!(read("decks/a.html"), "mine");
        assert_eq!(read("decks/kit.js"), "v2");
        assert_eq!(read("replaced-by-update/decks/kit.js"), "tweaked");
        assert!(!to.join("decks/b.html").exists());
        fs::remove_dir_all(base).unwrap();
    }
}
