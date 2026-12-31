//! A .bardi or PowerPoint file the person opened, for example with a double-click. The app's own page asks for its content.
use std::{fs, io::Read, path::{Path, PathBuf}, sync::Mutex};
use tauri::{AppHandle, Emitter, Manager, State};

const LARGEST: u64 = 100 * 1024 * 1024;

#[derive(Default)]
pub struct Opened(Mutex<Option<PathBuf>>);

fn is_deck_file(path: &Path) -> bool {
    path.extension().is_some_and(|e| ["bardi", "pptx"].iter().any(|k| e.eq_ignore_ascii_case(k)))
}

/// Remembers the file until the page asks, because at the start there is no page yet.
pub fn open(app: &AppHandle, path: PathBuf) {
    if !is_deck_file(&path) { return }
    *app.state::<Opened>().0.lock().unwrap_or_else(|e| e.into_inner()) = Some(path);
    let _ = app.emit_to("main", "opened", ());
}

/// The content of the file, once. Empty if none was opened.
#[tauri::command(async)]
pub fn opened_file(#[allow(unused)] app: AppHandle, opened: State<Opened>) -> Result<tauri::ipc::Response, String> {
    let Some(path) = opened.0.lock().unwrap_or_else(|e| e.into_inner()).take() else { return Ok(tauri::ipc::Response::new(Vec::new())) };
    let body = read(&path)?;
    #[cfg(target_os = "macos")]
    if !crate::icon::dressed(&path) { crate::icon::dress(&app, &path, &body) }
    Ok(tauri::ipc::Response::new(body))
}

fn read(path: &Path) -> Result<Vec<u8>, String> {
    let mut body = Vec::new();
    fs::File::open(path).and_then(|f| f.take(LARGEST + 1).read_to_end(&mut body)).map_err(|e| format!("The file could not be read. {e}"))?;
    if body.len() as u64 > LARGEST { return Err("This file is larger than 100 MB, which is more than Bardi opens.".into()) }
    if body.is_empty() { return Err("This file is empty.".into()) }
    Ok(body)
}

/// The page to show in the locked frame. See PREVIEW in server.rs.
#[tauri::command(async)]
pub fn preview_deck(request: tauri::ipc::Request) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(body) = request.body() else { return Err("No deck".into()) };
    *crate::server::PREVIEW.lock().unwrap_or_else(|e| e.into_inner()) = body.clone();
    Ok(())
}

#[test]
fn only_decks_open() {
    for yes in ["/a/Talk.bardi", "C:\\x\\My talk.BARDI", "/a/Talk.pptx", "C:\\x\\My talk.PPTX"] { assert!(is_deck_file(Path::new(yes)), "{yes}") }
    for no in ["/a/talk.html", "/etc/passwd", "--flag", ".bardi", "bardi", "/a/talk.ppt", ".pptx"] { assert!(!is_deck_file(Path::new(no)), "{no}") }
    let file = std::env::temp_dir().join(format!("bardi-opened-{}.bardi", std::process::id()));
    fs::write(&file, "").unwrap();
    assert!(read(&file).is_err());
    fs::write(&file, "deck").unwrap();
    assert_eq!(read(&file).unwrap(), b"deck");
    fs::remove_file(file).unwrap();
}
