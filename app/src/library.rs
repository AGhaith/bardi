//! The folder with the user's decks (~/Bardi) and the files they share.
use crate::{server, Library};
use std::{fs, io, path::{Path, PathBuf}, time::UNIX_EPOCH};
use tauri::{Manager, State};
use tauri_plugin_dialog::DialogExt;

/// Belongs to the user. The app only touches an example deck here, and only while it is still exactly as delivered.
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

/// Every file as the app delivered it, to tell which ones the user changed or deleted.
const DELIVERED: &str = ".delivered";

/// First start: copy everything. Later: bring the shared files up to date, keeping a copy of any the user changed,
/// add new example decks, and refresh the ones the user never touched.
pub fn prepare(from: &Path, to: &Path) -> io::Result<()> {
    let list = Path::new("decks/list.js");
    let first = !to.join(list).exists();
    let mut files = Vec::new();
    walk(from, from, &mut files)?;
    let (decks, shared): (Vec<_>, Vec<_>) = files.into_iter().filter(|f| f != list).partition(|f| is_users(f));
    let delivered = to.join(DELIVERED);
    for file in shared {
        let (new, target, record) = (fs::read(from.join(&file))?, to.join(&file), delivered.join(&file));
        let before = fs::read(&record).ok();
        let old = if target.exists() { Some(fs::read(&target)?) } else { None };
        if let Some(old) = old.as_ref().filter(|old| **old != new && before.as_ref() != Some(*old)) {
            let kept = to.join("replaced-by-update").join(&file);
            // up to 1.0.1 there was no record: this may be the plain file, which must not replace a copy kept earlier
            if before.is_some() || !kept.exists() {
                fs::create_dir_all(kept.parent().unwrap_or(to))?;
                fs::write(kept, old)?;
            }
        }
        for (path, now) in [(target, &old), (record, &before)] {
            if now.as_ref() == Some(&new) { continue }
            fs::create_dir_all(path.parent().unwrap_or(to))?;
            fs::write(path, &new)?;
        }
    }

    fs::create_dir_all(delivered.join("decks"))?;
    fs::create_dir_all(to.join("decks"))?;
    let mut fresh = Vec::new();
    for file in decks {
        let (new, before) = (fs::read(from.join(&file))?, fs::read(delivered.join(&file)).ok());
        let ours = match fs::read(to.join(&file)) {
            Ok(now) => now == new || before.is_some_and(|b| b == now),
            Err(why) if why.kind() == io::ErrorKind::NotFound => first || before.is_none(), // deleted by the user: stays deleted
            Err(_) => false,
        };
        if ours { fresh.push((file, new)) }
    }
    // The list goes first: if this stops halfway, the next start still adds the missing decks.
    let new = fs::read_to_string(from.join(list))?;
    if first {
        fs::write(to.join(list), &new)?;
    } else if let (Ok(now), false) = (fs::read_to_string(to.join(list)), fresh.is_empty()) {
        let names: Vec<_> = fresh.iter().map(|(f, _)| f.to_string_lossy().replace('\\', "/")).collect();
        let merged = merge_list(&now, &fs::read_to_string(delivered.join(list)).unwrap_or_default(), &new, &names);
        if merged != now { server::save(&to.join(list), merged.as_bytes())? }
    }
    for (file, new) in fresh {
        for target in [to.join(&file), delivered.join(&file)] {
            if fs::read(&target).map_or(true, |now| now != new) { server::save(&target, &new)? }
        }
    }
    fs::write(delivered.join(list), new)
}

/// The entries of a deck list: (deck file, the entry's text). They are written one property per line.
fn entries(list: &str) -> Vec<(&str, &str)> {
    list.split_inclusive("\n  },\n").filter_map(|part| {
        let text = &part[part.rfind("  {\n    file: '")?..];
        Some((text.split('\'').nth(1)?, text))
    }).filter(|(_, text)| text.ends_with("  },\n")).collect()
}

/// The user's list with the entries of `names` added or brought up to date. An entry the user changed stays as it is.
fn merge_list(now: &str, before: &str, new: &str, names: &[String]) -> String {
    let [mut out, before, new] = [now, before, new].map(|s| s.replace("\r\n", "\n"));
    let (before, new) = (entries(&before), entries(&new));
    for (i, (file, text)) in new.iter().enumerate().filter(|(_, (file, _))| names.iter().any(|n| n == file)) {
        if out.contains(&format!("{file}'")) || out.contains(&format!("{file}\"")) {
            if let Some((_, old)) = before.iter().find(|(f, _)| f == file) { out = out.replacen(old, text, 1) }
            continue;
        }
        // behind the example it follows in the app's own list, or at the top
        let place = new[..i].iter().rev().find_map(|(_, t)| out.find(t).map(|at| at + t.len()))
            .or_else(|| out.find("window.DECKS = [\n").map(|at| at + "window.DECKS = [\n".len()));
        if let Some(at) = place { out.insert_str(at, text) }
    }
    if out == now.replace("\r\n", "\n") { now.to_string() } else { out }
}

/// The app's own files as they are now, so that a chat cannot change them. `from` is the copy inside the app; it only says which files those are.
pub fn own_files(from: &Path, to: &Path) -> io::Result<Vec<(PathBuf, Vec<u8>)>> {
    let mut files = Vec::new();
    walk(from, from, &mut files)?;
    Ok(files.into_iter().filter(|f| !is_users(f)).filter_map(|f| { let body = fs::read(to.join(&f)).ok()?; Some((f, body)) }).collect())
}

/// Puts back what changed since `own_files` and returns the names.
pub fn mend(to: &Path, own: &[(PathBuf, Vec<u8>)]) -> Vec<String> {
    let changed = |file: &Path, body: &[u8]| fs::symlink_metadata(file).map_or(true, |m| !m.is_file()) || fs::read(file).map_or(true, |now| now != body);
    own.iter().filter(|(name, body)| {
        let file = to.join(name);
        if !changed(&file, body) { return false }
        if file.is_dir() && !file.is_symlink() { let _ = fs::remove_dir_all(&file); }
        let _ = fs::create_dir_all(file.parent().unwrap_or(to));
        server::save(&file, body).is_ok() // a rename, so a link left in its place is replaced and not followed
    }).map(|(name, _)| name.to_string_lossy().replace('\\', "/")).collect()
}

/// What belongs to a deck: decks, the list, pictures, videos and sounds. Everything else comes with the app. The backup takes fewer kinds (TAKES in backup.js).
fn deck_file(path: &str) -> bool {
    let parts: Vec<_> = path.split('/').collect();
    let plain = |n: &str| !n.is_empty() && !n.starts_with('.') && !n.contains(['\\', ':', '\0']);
    match parts[..] {
        ["decks", "list.js"] => true,
        ["decks", name] => plain(name) && name.ends_with(".html"),
        ["decks", "img", name] => plain(name) && [".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".svg", ".mp4", ".m4v", ".mov", ".webm", ".mp3", ".m4a", ".wav", ".ogg"].iter().any(|e| name.to_lowercase().ends_with(e)),
        _ => false,
    }
}

/// `id/name` of a file that came with a chat message, in the hidden folder .attached. `None` if it could point anywhere else.
pub fn attached(root: &Path, path: &str) -> Option<PathBuf> {
    let (id, name) = path.split_once('/')?;
    let plain = name.split('/').all(|n| !n.is_empty() && !n.starts_with('.') && !n.contains(['\\', ':', '<', '>', '"', '|', '?', '*']) && !n.contains(char::is_control));
    (plain && !id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric())).then(|| root.join(".attached").join(id).join(name))
}

#[tauri::command(async)]
pub fn attach_file(library: State<Library>, request: tauri::ipc::Request) -> Result<(), String> {
    let path = request.headers().get("path").and_then(|p| server::decode(p.to_str().ok()?)).ok_or("No path")?;
    let tauri::ipc::InvokeBody::Raw(body) = request.body() else { return Err("No content".into()) };
    let file = attached(&library.0, &path).ok_or("Not an attached file")?;
    fs::create_dir_all(file.parent().unwrap_or(&library.0)).map_err(text)?;
    server::save(&file, body).map_err(text)
}

#[tauri::command(async)]
pub fn read_attached(library: State<Library>, path: String) -> Result<tauri::ipc::Response, String> {
    fs::read(attached(&library.0, &path).ok_or("Not an attached file")?).map(tauri::ipc::Response::new).map_err(text)
}

const MOST_FILES: usize = 300;
const MOST_BYTES: u64 = 100 * 1024 * 1024;

/// Copies a folder or file the person named in a message, so the assistant can read it and the original stays as it is.
/// `words` starts with the path and may go on after it. Gives { path, name, folder, files, left }, or null if nothing is there.
#[tauri::command(async)]
pub fn attach_path(app: tauri::AppHandle, library: State<Library>, id: String, words: String) -> Result<Option<serde_json::Value>, String> {
    let home = app.path().home_dir().map_err(text)?;
    let Some((path, from)) = named(&words, &home) else { return Ok(None) };
    let into = attached(&library.0, &format!("{id}/x")).and_then(|p| p.parent().map(Path::to_path_buf)).ok_or("Not a valid id")?;
    let (files, left) = take(&from, &into, &home, &library.0)?;
    let name = from.file_name().unwrap_or_default().to_string_lossy().into_owned();
    Ok(Some(serde_json::json!({ "path": path, "name": name, "folder": from.is_dir(), "files": files, "left": left })))
}

/// The longest start of `words` that is a path on this computer: names can have spaces, and a sentence can go on after them.
fn named(words: &str, home: &Path) -> Option<(String, PathBuf)> {
    let mut end = words.len();
    loop {
        let path = words[..end].trim_end();
        let path = if cfg!(windows) { path.trim_end_matches('.') } else { path }; // Windows ignores a dot at the end of a name
        for path in [path, path.trim_end_matches(['.', ',', ';', ':', '!', '?', ')'])] {
            for plain in [path.to_string(), path.replace("\\ ", " ")] { // a terminal writes a space as `\ `
                let full = match plain.strip_prefix('~') { Some(rest) => home.join(rest.trim_start_matches(['/', '\\'])), None => PathBuf::from(&plain) };
                if full.is_absolute() && full.exists() { return Some((path.into(), full.canonicalize().ok()?)); }
            }
        }
        end = words[..end].rfind(char::is_whitespace)?;
    }
}

/// Copies what an assistant may see, nearest files first. Gives their new names and how many were left out.
fn take(from: &Path, into: &Path, home: &Path, library: &Path) -> Result<(Vec<String>, usize), String> {
    let (home, library) = (home.canonicalize().map_err(text)?, library.canonicalize().map_err(text)?);
    if home.starts_with(from) { return Err("That is too much to read at once. Name a folder inside it.".into()) }
    if from.starts_with(&library) || library.starts_with(from) { return Err("That is Bardi's own folder. Its decks can be read without a path.".into()) }
    let private = |name: &str| name.starts_with('.') || ["Library", "AppData"].contains(&name);
    if from.strip_prefix(&home).unwrap_or(from).iter().any(|n| private(&n.to_string_lossy())) { return Err("That is a hidden or system folder, which Bardi does not open.".into()) }
    let (mut files, mut left, mut size, mut dirs) = (Vec::new(), 0, 0, std::collections::VecDeque::from([from.to_path_buf()]));
    let mut names = std::collections::HashSet::new();
    let mut one = |file: &Path, len: u64| -> Result<bool, String> {
        let name = file.file_name().unwrap_or_default().to_string_lossy();
        if secret(&name, len) || files.len() >= MOST_FILES || size + len > MOST_BYTES { return Ok(false) }
        let mut to = file.strip_prefix(from).ok().filter(|p| !p.as_os_str().is_empty()).unwrap_or(Path::new(&*name)).iter().map(|n| plain_name(&n.to_string_lossy())).collect::<Vec<_>>().join("/");
        while !names.insert(to.to_lowercase()) { to = format!("{}/2-{}", to.rsplit_once('/').map_or("2", |p| p.0), to.rsplit('/').next().unwrap_or_default()); }
        let full = into.join(&to);
        fs::create_dir_all(full.parent().unwrap_or(into)).map_err(text)?;
        if fs::copy(file, full).is_err() { return Ok(false) } // not readable for this user
        size += len;
        files.push(to);
        Ok(true)
    };
    if from.is_file() {
        if !one(from, fs::metadata(from).map_err(text)?.len())? { return Err("That file is too large, or holds a key or password.".into()) }
        return Ok((files, 0));
    }
    let mut seen = 0;
    while let Some(dir) = dirs.pop_front() {
        let Ok(read) = fs::read_dir(&dir) else { left += 1; continue };
        let mut entries: Vec<_> = read.flatten().collect();
        entries.sort_by_key(|e| e.file_name());
        for entry in entries {
            seen += 1;
            if seen > 20_000 { return Ok((files, left)) } // not a folder for a deck
            let (name, Ok(kind)) = (entry.file_name(), entry.file_type()) else { continue };
            let name = name.to_string_lossy();
            if name.starts_with('.') || kind.is_symlink() { continue } // a link could lead anywhere
            if kind.is_dir() { if !["node_modules", "target", "__pycache__", "venv", "vendor"].contains(&&*name) { dirs.push_back(entry.path()); } }
            else if !one(&entry.path(), entry.metadata().map_err(text)?.len())? { left += 1; }
        }
    }
    Ok((files, left))
}

/// Keys and password files stay where they are. A small .key is one; a large one is a Keynote file.
fn secret(name: &str, len: u64) -> bool {
    let name = name.to_lowercase();
    ["pem", "p12", "pfx", "kdbx", "keychain-db", "ppk", "jks", "keystore"].iter().any(|e| name.ends_with(&format!(".{e}"))) || name.ends_with(".key") && len < 20_000
        || ["id_rsa", "id_ed25519", "id_ecdsa", "credentials", "client_secret", "secrets."].iter().any(|s| name.starts_with(s)) || name.ends_with(".env")
}

/// As `safeName` in attach.js: fine as a file on every system, and in the address of a picture.
fn plain_name(name: &str) -> String {
    let mut out = String::new();
    for c in name.chars() { if c.is_alphanumeric() || "._-".contains(c) { out.push(c) } else if !out.ends_with('-') { out.push('-') } }
    let out = out.trim_start_matches(['.', '-']);
    if out.is_empty() { "file".into() } else { out.into() }
}

/// Copies an attached picture or video to the decks, once a slide uses it.
#[tauri::command(async)]
pub fn place_attached(library: State<Library>, from: String, to: String) -> Result<(), String> { place(&library.0, &from, &to).map_err(text) }

fn place(root: &Path, from: &str, to: &str) -> io::Result<()> {
    let file = attached(root, from).filter(|_| to.starts_with("decks/img/") && deck_file(to)).ok_or_else(|| io::Error::other("Not an attached file"))?;
    let to = root.join(to);
    if to.exists() { return Ok(()) }
    fs::create_dir_all(root.join("decks/img"))?;
    fs::copy(file, to).map(|_| ())
}

/// Deletes the attached files that no chat has any more.
#[tauri::command(async)]
pub fn keep_attached(library: State<Library>, ids: Vec<String>) -> Result<(), String> { keep_only(&library.0.join(".attached"), &ids).map_err(text) }

fn keep_only(dir: &Path, ids: &[String]) -> io::Result<()> {
    if !dir.is_dir() || dir.is_symlink() { return Ok(()) }
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        if entry.file_type()?.is_dir() && !ids.iter().any(|id| entry.file_name() == id.as_str()) { fs::remove_dir_all(entry.path())?; }
    }
    Ok(())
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
        if !deck_file(&path) { continue }
        let meta = fs::metadata(library.0.join(&file)).map_err(text)?;
        let time = meta.modified().map_err(text)?.duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos();
        out.push(serde_json::json!({ "path": path, "stamp": format!("{time:x}-{:x}", meta.len()), "size": meta.len() }));
    }
    Ok(out.into())
}

#[tauri::command(async)]
pub fn read_file(library: State<Library>, path: String) -> Result<tauri::ipc::Response, String> {
    if !deck_file(&path) { return Err("Not a deck file".into()) }
    fs::read(library.0.join(path)).map(tauri::ipc::Response::new).map_err(text)
}

#[tauri::command(async)]
pub fn write_file(library: State<Library>, request: tauri::ipc::Request) -> Result<(), String> {
    let path = request.headers().get("path").and_then(|p| server::decode(p.to_str().ok()?)).ok_or("No path")?;
    let tauri::ipc::InvokeBody::Raw(body) = request.body() else { return Err("No content".into()) };
    if !deck_file(&path) { return Err("Not a deck file".into()) }
    let file = library.0.join(path);
    fs::create_dir_all(file.parent().unwrap_or(&library.0)).map_err(text)?;
    server::save(&file, body).map_err(text)
}

/// Takes a deck out of the library. The file is kept in the folder `deleted`, under a name that is still free.
fn remove(root: &Path, path: &str) -> io::Result<()> {
    if !deck_file(path) || !path.ends_with(".html") { return Err(io::Error::other("Not a deck")) }
    let (file, bin) = (root.join(path), root.join("deleted"));
    fs::create_dir_all(&bin)?;
    let stem = file.file_stem().unwrap_or_default().to_string_lossy().into_owned();
    let to = (1..).map(|n| bin.join(if n == 1 { format!("{stem}.html") } else { format!("{stem} {n}.html") })).find(|f| !f.exists()).expect("numbers do not run out");
    fs::rename(file, to)
}

/// Names a new deck may not take. A deleted deck keeps its own: its share link, its place in the store and its backup go by it.
fn taken(root: &Path) -> io::Result<Vec<String>> {
    let (mut files, mut gone) = (Vec::new(), Vec::new());
    walk(&root.join("decks"), root, &mut files)?;
    let bin = root.join("deleted");
    if bin.is_dir() { walk(&bin, &bin, &mut gone)?; }
    files.extend(gone.iter().map(|f| Path::new("decks").join(f)));
    Ok(files.iter().map(|f| f.to_string_lossy().replace('\\', "/")).collect())
}

#[tauri::command(async)]
pub fn taken_names(library: State<Library>) -> Result<Vec<String>, String> { taken(&library.0).map_err(text) }

#[tauri::command(async)]
pub fn delete_deck(library: State<Library>, path: String) -> Result<(), String> { remove(&library.0, &path).map_err(text) }

/// Puts a picture in Downloads under a name that is still free, and returns that name.
#[tauri::command(async)]
pub fn save_picture(app: tauri::AppHandle, request: tauri::ipc::Request) -> Result<String, String> {
    let name = request.headers().get("name").and_then(|p| server::decode(p.to_str().ok()?)).ok_or("No name")?;
    let tauri::ipc::InvokeBody::Raw(body) = request.body() else { return Err("No picture".into()) };
    if !body.starts_with(b"\x89PNG") { return Err("Not a picture".into()) }
    new_file(&app.path().download_dir().map_err(text)?, &name, " code", "png", body).map_err(text)
}

/// Asks where a deck goes, as a .bardi file or as a web page, and returns the name it got there. Nothing if the person changes their mind.
#[tauri::command(async)]
pub fn save_deck(window: tauri::WebviewWindow, request: tauri::ipc::Request) -> Result<Option<String>, String> {
    let name = request.headers().get("name").and_then(|p| server::decode(p.to_str().ok()?)).ok_or("No name")?;
    let tauri::ipc::InvokeBody::Raw(body) = request.body() else { return Err("No deck".into()) };
    let (kind, end) = if body.starts_with(b"\x1f\x8b") { ("Bardi file", "bardi") } else if body.starts_with(b"<!doctype html>") { ("Web page", "html") } else { return Err("Not a deck".into()) };
    let ask = window.dialog().file().set_parent(&window).set_file_name(format!("{}.{end}", plain(&name))).add_filter(kind, &[end]);
    let Some(to) = ask.blocking_save_file() else { return Ok(None) };
    let to = with_end(to.into_path().map_err(text)?, end).map_err(text)?;
    server::save(&to, body).map_err(text)?;
    #[cfg(target_os = "macos")]
    if end == "bardi" { crate::icon::dress(window.app_handle(), &to, body); }
    Ok(Some(to.file_name().unwrap_or_default().to_string_lossy().into_owned()))
}

/// The save window asked about replacing the name that was typed, not about the one with the ending added here.
fn with_end(mut to: PathBuf, end: &str) -> io::Result<PathBuf> {
    if to.extension().is_some_and(|e| e.eq_ignore_ascii_case(end)) { return Ok(to) }
    to.as_mut_os_string().push(format!(".{end}"));
    if to.exists() { return Err(io::Error::other(format!("There is already a file called {}. Choose another name.", to.file_name().unwrap_or_default().to_string_lossy()))) }
    Ok(to)
}

fn plain(name: &str) -> String { name.chars().map(|c| if c.is_alphanumeric() || " -_".contains(c) { c } else { '-' }).take(80).collect() }

fn new_file(dir: &Path, name: &str, after: &str, end: &str, body: &[u8]) -> io::Result<String> {
    let plain = plain(name);
    for n in 1..1000 {
        let file = if n == 1 { format!("{plain}{after}.{end}") } else { format!("{plain}{after} {n}.{end}") };
        match fs::OpenOptions::new().write(true).create_new(true).open(dir.join(&file)) {
            Ok(mut to) => return io::Write::write_all(&mut to, body).map(|_| file),
            Err(why) if why.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(why) => return Err(why),
        }
    }
    Err(io::Error::other("Too many files with that name in Downloads."))
}

const KEPT: usize = 30;

/// Copies the decks and the list as they are now, so a chat message can be undone. Returns the copy's name.
/// A deck that is the same as in the copy before shares that file, so 30 copies of many decks stay small on Windows too.
fn keep(root: &Path) -> io::Result<String> {
    let history = root.join(".history");
    fs::create_dir_all(&history)?;
    let mut old: Vec<u64> = fs::read_dir(&history)?.flatten().filter_map(|e| e.file_name().to_str()?.parse().ok()).collect();
    old.sort_unstable();
    let name = old.last().map_or(1, |n| n + 1);
    let to = history.join(name.to_string()).join("decks");
    let last = old.last().map(|n| history.join(n.to_string()).join("decks"));
    fs::create_dir_all(&to)?;
    for entry in fs::read_dir(root.join("decks"))?.flatten() {
        let file = entry.file_name();
        if !is_users(&Path::new("decks").join(&file)) { continue }
        let (now, target) = (fs::read(entry.path())?, to.join(&file));
        let before = last.as_ref().map(|dir| dir.join(&file)).filter(|b| fs::read(b).is_ok_and(|b| b == now));
        if before.is_some_and(|b| fs::hard_link(b, &target).is_ok()) { continue } // some disks have no links
        fs::write(target, now)?;
    }
    for n in old.iter().rev().skip(KEPT - 1) { fs::remove_dir_all(history.join(n.to_string()))?; }
    Ok(name.to_string())
}

/// Puts files back the way copy `name` has them; one that was not there yet is taken away.
/// Everything is copied first, so the returned name undoes this too.
fn put_back(root: &Path, name: &str, files: &[String]) -> io::Result<String> {
    let from = root.join(".history").join(name);
    if name.is_empty() || !name.bytes().all(|b| b.is_ascii_digit()) || !from.is_dir() || files.iter().any(|f| !deck_file(f) || !is_users(Path::new(f))) {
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
    fn attached_files_stay_in_their_folder() {
        let root = std::env::temp_dir().join(format!("bardi-attached-{}", std::process::id()));
        for bad in ["a", "/x.png", "../x.png", "a/../x.png", "a/.x", "a/b/../c.png", "a/b//c.png", "a/b\\c.png", "a/", "a b/x.png", "a/c:x.png"] { assert!(attached(&root, bad).is_none(), "{bad}"); }
        for id in ["one", "two"] { fs::create_dir_all(root.join(".attached").join(id)).unwrap(); fs::write(attached(&root, &format!("{id}/x.png")).unwrap(), id).unwrap(); }
        place(&root, "one/x.png", "decks/img/one-x.png").unwrap();
        assert_eq!(fs::read(root.join("decks/img/one-x.png")).unwrap(), b"one");
        place(&root, "two/x.png", "decks/img/one-x.png").unwrap(); // what is there stays
        assert_eq!(fs::read(root.join("decks/img/one-x.png")).unwrap(), b"one");
        for bad in ["decks/a.html", "decks/list.js", "engine/kit.js", "decks/img/../a.html"] { assert!(place(&root, "one/x.png", bad).is_err(), "{bad}"); }
        keep_only(&root.join(".attached"), &["two".into()]).unwrap();
        assert!(!root.join(".attached/one").exists() && root.join(".attached/two/x.png").exists());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_named_folder_is_copied_without_secrets() {
        let base = std::env::temp_dir().join(format!("bardi-folder-{}", std::process::id()));
        let (home, library) = (base.join("home"), base.join("home/Bardi"));
        for f in ["My Talk/notes.md", "My Talk/pics/a cat.png", "My Talk/pics/a-cat.png", "My Talk/.env", "My Talk/server.pem", "My Talk/node_modules/x.js", ".ssh/config", "Bardi/decks/a.html"] {
            fs::create_dir_all(home.join(f).parent().unwrap()).unwrap();
            fs::write(home.join(f), f).unwrap();
        }
        #[cfg(unix)]
        std::os::unix::fs::symlink(home.join(".ssh"), home.join("My Talk/link")).unwrap();
        let talk = home.join("My Talk").canonicalize().unwrap();
        for (words, path) in [("~/My Talk and make a deck", "~/My Talk"), ("~/My\\ Talk, please", "~/My\\ Talk"), ("~/My Talk.", "~/My Talk")] {
            assert_eq!(named(words, &home), Some((path.into(), talk.clone())), "{words}");
        }
        assert_eq!(named("~/No Such Thing here", &home), None); // "~" alone is not what was meant
        let (files, left) = take(&talk, &base.join("into"), &home, &library).unwrap();
        assert_eq!((files, left), (vec!["notes.md".into(), "pics/a-cat.png".into(), "pics/2-a-cat.png".into()], 1));
        assert_eq!(fs::read(base.join("into/notes.md")).unwrap(), b"My Talk/notes.md");
        for bad in [home.clone(), home.join(".ssh"), library.clone(), base.clone()] { assert!(take(&bad.canonicalize().unwrap(), &base.join("no"), &home, &library).is_err(), "{bad:?}"); }
        assert!(!base.join("no").exists());
        assert_eq!(take(&talk.join("notes.md"), &base.join("one"), &home, &library).unwrap().0, ["notes.md"]);
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn the_app_stays_inside_the_decks_folder() {
        for ok in ["decks/list.js", "decks/coffee.html", "decks/img/a.PNG", "decks/img/a.mp4"] { assert!(deck_file(ok), "{ok}") }
        for no in ["engine/kit.js", "index.html", "../x.html", "decks/../x.html", "decks/..\\x.html", "decks/img/../../a.png", "decks/C:x.html", "/decks/a.html", "decks/.a.html", "decks/a.mp4", "decks/img/a.exe"] {
            assert!(!deck_file(no), "{no}");
        }
    }

    #[test]
    fn an_update_keeps_only_what_the_user_changed() {
        let base = std::env::temp_dir().join(format!("bardi-kept-{}", std::process::id()));
        let (from, to) = (base.join("from"), base.join("to"));
        for dir in ["engine", "decks"] { fs::create_dir_all(from.join(dir)).unwrap(); }
        fs::write(from.join("decks/list.js"), "window.DECKS = [\n];\n").unwrap();
        let deliver = |version: &str| { for f in ["engine/theme.css", "engine/kit.js"] { fs::write(from.join(f), version).unwrap(); } prepare(&from, &to).unwrap(); };
        let kept = |f: &str| fs::read_to_string(to.join("replaced-by-update/engine").join(f)).ok();
        deliver("1");
        fs::write(to.join("engine/theme.css"), "mine").unwrap();
        deliver("2");
        assert_eq!((kept("theme.css").as_deref(), kept("kit.js")), (Some("mine"), None));
        deliver("3");
        assert_eq!(kept("theme.css").as_deref(), Some("mine"), "the next update leaves the copy alone");
        assert_eq!(fs::read_to_string(to.join("engine/theme.css")).unwrap(), "3");
        fs::remove_dir_all(to.join(DELIVERED).join("engine")).unwrap(); // as 1.0.1 left it
        deliver("4");
        assert_eq!((kept("theme.css").as_deref(), kept("kit.js").as_deref()), (Some("mine"), Some("3")));
        fs::write(to.join("engine/theme.css"), "mine again").unwrap();
        deliver("5");
        assert_eq!(kept("theme.css").as_deref(), Some("mine again"));
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn a_chat_cannot_change_the_app() {
        let base = std::env::temp_dir().join(format!("bardi-mend-{}", std::process::id()));
        let (from, to) = (base.join("from"), base.join("to"));
        fs::create_dir_all(from.join("engine/fonts")).unwrap();
        fs::create_dir_all(from.join("decks")).unwrap();
        for name in ["index.html", "AGENTS.md", "decks/list.js", "decks/a.html", "engine/kit.js", "engine/theme.css", "engine/fonts/a.woff2"] { fs::write(from.join(name), name).unwrap(); }
        prepare(&from, &to).unwrap();
        fs::write(to.join("engine/theme.css"), "my own change").unwrap();
        let own = own_files(&from, &to).unwrap();
        assert!(mend(&to, &own).is_empty());
        for name in ["engine/kit.js", "decks/a.html", "decks/list.js", "decks/new.html"] { fs::write(to.join(name), "changed").unwrap(); }
        fs::remove_file(to.join("index.html")).unwrap();
        fs::remove_dir_all(to.join("engine/fonts")).unwrap();
        #[cfg(unix)]
        {
            fs::write(base.join("outside"), "outside").unwrap();
            fs::remove_file(to.join("AGENTS.md")).unwrap();
            std::os::unix::fs::symlink(base.join("outside"), to.join("AGENTS.md")).unwrap();
        }
        let mut back = mend(&to, &own);
        back.sort();
        let read = |p: &str| fs::read_to_string(to.join(p)).unwrap();
        assert_eq!(back, if cfg!(unix) { vec!["AGENTS.md", "engine/fonts/a.woff2", "engine/kit.js", "index.html"] } else { vec!["engine/fonts/a.woff2", "engine/kit.js", "index.html"] });
        for name in ["index.html", "AGENTS.md", "engine/kit.js", "engine/fonts/a.woff2"] { assert_eq!(read(name), name); }
        assert_eq!(read("engine/theme.css"), "my own change");
        for name in ["decks/a.html", "decks/list.js", "decks/new.html"] { assert_eq!(read(name), "changed"); }
        #[cfg(unix)]
        assert_eq!(fs::read_to_string(base.join("outside")).unwrap(), "outside");
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn a_saved_deck_keeps_its_ending_and_replaces_only_what_was_asked() {
        let dir = std::env::temp_dir().join(format!("bardi-ending-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("taken.bardi"), b"x").unwrap();
        assert_eq!(with_end(dir.join("taken.bardi"), "bardi").unwrap(), dir.join("taken.bardi"), "the save window has asked");
        assert_eq!(with_end(dir.join("v1.2"), "bardi").unwrap(), dir.join("v1.2.bardi"));
        assert!(with_end(dir.join("taken"), "bardi").is_err(), "nobody was asked about this one");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_picture_never_replaces_a_file_or_leaves_the_folder() {
        let dir = std::env::temp_dir().join(format!("bardi-picture-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        assert_eq!(new_file(&dir, "my deck", " code", "png", b"a").unwrap(), "my deck code.png");
        assert_eq!(new_file(&dir, "my deck", " code", "png", b"b").unwrap(), "my deck code 2.png");
        assert_eq!(fs::read(dir.join("my deck code.png")).unwrap(), b"a");
        assert_eq!(new_file(&dir, "../../x", " code", "png", b"c").unwrap(), "------x code.png");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_deleted_deck_is_kept() {
        let root = std::env::temp_dir().join(format!("bardi-deleted-{}", std::process::id()));
        fs::create_dir_all(root.join("decks/img")).unwrap();
        assert!(taken(&root).unwrap().is_empty());
        for body in ["one", "two"] {
            fs::write(root.join("decks/a b.html"), body).unwrap();
            remove(&root, "decks/a b.html").unwrap();
        }
        assert_eq!(fs::read(root.join("deleted/a b.html")).unwrap(), b"one");
        assert_eq!(fs::read(root.join("deleted/a b 2.html")).unwrap(), b"two");
        fs::write(root.join("index.html"), "menu").unwrap();
        fs::write(root.join("decks/list.js"), "list").unwrap();
        let names = taken(&root).unwrap();
        for yes in ["decks/a b.html", "decks/a b 2.html", "decks/list.js"] { assert!(names.iter().any(|n| n == yes), "{yes}"); }
        for no in ["index.html", "decks/list.js", "decks/../index.html", "decks/none.html"] { assert!(remove(&root, no).is_err(), "{no}"); }
        fs::remove_dir_all(root).unwrap();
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
        for (name, file) in [("../x", "decks/a.html"), ("99", "decks/a.html"), (&point, "engine/kit.js"), (&point, "../a.html")] {
            assert!(put_back(&root, name, &[file.to_string()]).is_err(), "{name} {file}");
        }
        for _ in 0..40 { keep(&root).unwrap(); }
        assert_eq!(fs::read_dir(root.join(".history")).unwrap().count(), KEPT);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn updates_bring_new_and_better_examples() {
        let base = std::env::temp_dir().join(format!("bardi-examples-{}", std::process::id()));
        let (from, to) = (base.join("from"), base.join("to"));
        let entry = |name: &str, about: &str| format!("  {{\n    file: 'decks/{name}.html',\n    about: '{about}',\n  }},\n");
        let list = |all: &[(&str, &str)]| format!("// decks\nwindow.DECKS = [\n{}];\n", all.iter().map(|(n, a)| entry(n, a)).collect::<String>());
        let ship = |all: &[(&str, &str)]| {
            fs::create_dir_all(from.join("decks")).unwrap();
            fs::write(from.join("decks/list.js"), list(all)).unwrap();
            for (name, body) in all { fs::write(from.join(format!("decks/{name}.html")), body).unwrap(); }
            prepare(&from, &to).unwrap();
        };
        let read = |p: &str| fs::read_to_string(to.join("decks").join(p)).unwrap();
        ship(&[("same", "1"), ("edited", "1"), ("gone", "1")]);

        // the user changes one, deletes one, and adds their own
        fs::write(to.join("decks/edited.html"), "mine").unwrap();
        fs::remove_file(to.join("decks/gone.html")).unwrap();
        fs::write(to.join("decks/own.html"), "own").unwrap();
        fs::write(to.join("decks/list.js"), list(&[("own", "x"), ("same", "1"), ("edited", "1")])).unwrap();

        let second = [("same", "2"), ("new", "2"), ("edited", "2"), ("gone", "2")];
        for _ in 0..2 { // a second start changes nothing more
            ship(&second);
            assert_eq!(["same.html", "new.html", "edited.html", "own.html"].map(read), ["2", "2", "mine", "own"]);
            assert!(!to.join("decks/gone.html").exists());
            assert_eq!(read("list.js"), list(&[("own", "x"), ("same", "2"), ("new", "2"), ("edited", "1")]));
        }

        // a new example the user deletes stays deleted, and their own deck with the name of a later example is safe
        fs::remove_file(to.join("decks/new.html")).unwrap();
        fs::write(to.join("decks/list.js"), list(&[("own", "x"), ("same", "2")])).unwrap();
        ship(&[("same", "3"), ("new", "3"), ("own", "3")]);
        assert_eq!(["same.html", "own.html"].map(read), ["3", "own"]);
        assert!(!to.join("decks/new.html").exists());
        assert_eq!(read("list.js"), list(&[("own", "x"), ("same", "3")]));

        // a list written another way is left alone, apart from a new entry
        fs::write(to.join("decks/list.js"), "window.DECKS = [\n  { file: \"decks/same.html\" }\n];\n").unwrap();
        ship(&[("same", "4"), ("later", "4")]);
        assert_eq!(read("list.js"), format!("window.DECKS = [\n{}  {{ file: \"decks/same.html\" }}\n];\n", entry("later", "4")));
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn the_real_list_can_be_merged() {
        let list = include_str!("../../decks/list.js").replace("\r\n", "\n");
        let found = entries(&list);
        assert_eq!(found.len(), list.matches("file: '").count());
        let without = list.replace(found[1].1, "");
        assert_eq!(merge_list(&without, "", &list, &[found[1].0.to_string()]), list);
    }

    #[test]
    fn updates_keep_the_users_work() {
        let base = std::env::temp_dir().join(format!("bardi-library-{}", std::process::id()));
        let (from, to) = (base.join("from"), base.join("to"));
        fs::create_dir_all(from.join("decks")).unwrap();
        fs::create_dir_all(from.join("engine")).unwrap();
        for (name, body) in [("decks/list.js", "list"), ("decks/a.html", "a"), ("decks/b.html", "b"), ("engine/kit.js", "v1")] {
            fs::write(from.join(name), body).unwrap();
        }
        prepare(&from, &to).unwrap();
        fs::write(to.join("decks/a.html"), "mine").unwrap();
        fs::write(to.join("engine/kit.js"), "tweaked").unwrap();
        fs::remove_file(to.join("decks/b.html")).unwrap();
        fs::write(from.join("engine/kit.js"), "v2").unwrap();
        prepare(&from, &to).unwrap();
        let read = |p: &str| fs::read_to_string(to.join(p)).unwrap();
        assert_eq!(read("decks/a.html"), "mine");
        assert_eq!(read("engine/kit.js"), "v2");
        assert_eq!(read("replaced-by-update/engine/kit.js"), "tweaked");
        assert!(!to.join("decks/b.html").exists());
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn copies_share_what_did_not_change() {
        let root = std::env::temp_dir().join(format!("bardi-share-{}", std::process::id()));
        fs::create_dir_all(root.join("decks")).unwrap();
        let write = |name: &str, text: &str| fs::write(root.join("decks").join(name), text).unwrap();
        let kept = |n: &str, name: &str| root.join(".history").join(n).join("decks").join(name);
        write("same.html", "one");
        write("other.html", "one");
        let first = keep(&root).unwrap();
        write("other.html", "two"); // written in place, as an agent does
        let second = keep(&root).unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::MetadataExt;
            let file = |path: PathBuf| fs::metadata(path).unwrap().ino();
            assert_eq!(file(kept(&first, "same.html")), file(kept(&second, "same.html")));
            assert_ne!(file(kept(&second, "same.html")), file(root.join("decks/same.html")), "never the deck itself");
        }
        write("same.html", "three");
        assert_eq!((fs::read(kept(&first, "same.html")).unwrap(), fs::read(kept(&first, "other.html")).unwrap(), fs::read(kept(&second, "other.html")).unwrap()), (b"one".to_vec(), b"one".to_vec(), b"two".to_vec()));
        put_back(&root, &first, &["decks/same.html".into(), "decks/other.html".into()]).unwrap();
        write("same.html", "four");
        assert_eq!(fs::read(kept(&second, "same.html")).unwrap(), b"one", "a deck that came back is a file of its own");
        fs::remove_dir_all(&root).unwrap();
    }
}
