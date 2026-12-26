//! Finds a newer Bardi on GitHub, downloads it and swaps it in. `pubkey` in tauri.conf.json decides which downloads are genuine.
use crate::agents;
use std::path::Path;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{ipc::Channel, AppHandle, Manager, State};
use tauri_plugin_updater::{Error, Update, UpdaterExt};

/// The version that was found, and its files once they are downloaded.
#[derive(Default)]
pub struct Found(Mutex<Option<(Update, Option<Vec<u8>>)>>);

fn explain(error: Error) -> String {
    match error {
        Error::Minisign(_) | Error::Base64(_) | Error::SignatureUtf8(_) => "The download is not a genuine Bardi, so it was thrown away.".into(),
        Error::Reqwest(_) | Error::Network(_) | Error::ReleaseNotFound => "The update cannot be reached. Check your connection, then try again.".into(),
        other => other.to_string(),
    }
}

/// macOS runs an app from a read-only place until it is moved out of the disk image or Downloads.
fn stuck(exe: &Path) -> bool {
    cfg!(target_os = "macos") && (exe.starts_with("/Volumes") || exe.components().any(|c| c.as_os_str() == "AppTranslocation"))
}

#[tauri::command]
pub async fn find_update(app: AppHandle, found: State<'_, Found>) -> Result<Option<serde_json::Value>, String> {
    let quitting = app.clone();
    let updater = app.updater_builder().timeout(Duration::from_secs(20))
        .on_before_exit(move || quitting.state::<agents::Running>().stop()) // Windows ends the app without RunEvent::Exit
        .build().map_err(explain)?;
    let Some(mut update) = updater.check().await.map_err(explain)? else { return Ok(None) };
    update.timeout = None; // a slow download may take longer than a check
    let about = serde_json::json!({ "version": update.version, "notes": update.body });
    *found.0.lock().unwrap() = Some((update, None));
    Ok(Some(about))
}

/// Sends `[bytes so far, bytes in all]`; the second is null when the server does not say.
#[tauri::command]
pub async fn download_update(found: State<'_, Found>, progress: Channel<(u64, Option<u64>)>) -> Result<(), String> {
    if std::env::current_exe().is_ok_and(|exe| stuck(&exe)) { return Err("Move Bardi to your Applications folder and open it from there. Then update.".into()) }
    let update = found.0.lock().unwrap().as_ref().map(|(update, _)| update.clone()).ok_or("Check for updates first.")?;
    let (mut done, mut told) = (0, 0);
    let bytes = update.download(|size, total| {
        done += size as u64;
        if done - told > 100_000 || Some(done) == total { told = done; let _ = progress.send((done, total)); }
    }, || {}).await.map_err(explain)?;
    *found.0.lock().unwrap() = Some((update, Some(bytes)));
    Ok(())
}

#[tauri::command(async)]
pub fn install_update(app: AppHandle, found: State<Found>) -> Result<(), String> {
    match &*found.0.lock().unwrap() {
        Some((update, Some(bytes))) => update.install(bytes).map_err(explain)?,
        _ => return Err("Download the update first.".into()),
    }
    app.restart()
}

#[test]
fn knows_where_an_update_cannot_go() {
    assert_eq!(stuck(Path::new("/Volumes/Bardi/Bardi.app/Contents/MacOS/bardi")), cfg!(target_os = "macos"));
    assert_eq!(stuck(Path::new("/private/var/folders/x/T/AppTranslocation/1/d/Bardi.app/Contents/MacOS/bardi")), cfg!(target_os = "macos"));
    assert!(!stuck(Path::new("/Applications/Bardi.app/Contents/MacOS/bardi")));
}
