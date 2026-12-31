#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod agents;
#[cfg(target_os = "macos")]
mod icon;
mod library;
mod opened;
mod server;
mod update;

use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use tauri::webview::NewWindowResponse;
use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

pub struct Library(pub PathBuf);
struct Port(u16);

#[tauri::command]
fn server_url(port: tauri::State<Port>) -> String {
    format!("http://127.0.0.1:{}/", port.0)
}

fn main() {
    let builder = tauri::Builder::default();
    // on Windows a double-click starts the app again: hand the file to the one that is open. Must be the first plugin
    #[cfg(windows)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, folder| {
        if let Some(file) = args.get(1) { opened::open(app, PathBuf::from(folder).join(file)); }
        if let Some(window) = app.get_webview_window("main") { let _ = window.unminimize(); let _ = window.set_focus(); }
    }));
    builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init()) // for save_deck. No capability names it, so no page can call it
        .manage(agents::Both::default())
        .manage(update::Found::default())
        .manage(opened::Opened::default())
        .setup(|app| {
            let root = std::env::var_os("BARDI_HOME")
                .map(PathBuf::from)
                .unwrap_or(app.path().home_dir()?.join("Bardi"));
            library::prepare(&app.path().resource_dir()?.join("library"), &root)?;
            let handle = app.handle().clone();
            let port = server::start(root.clone(), move |query| {
                let _ = handle.emit_to("main", "signed-in", query);
                if let Some(window) = handle.get_webview_window("main") { let _ = window.set_focus(); }
            })?;
            app.manage(Port(port));
            app.manage(Library(root));
            #[cfg(not(target_os = "macos"))]
            if let Some(file) = std::env::args_os().nth(1) { opened::open(app.handle(), file.into()); }
            let handle = app.handle().clone();
            let opened = AtomicUsize::new(0);

            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .on_navigation(move |url| may_show(url, port)) // a deck must not take the window, and what it knows, to a website
                .title("Bardi")
                .inner_size(1440.0, 900.0)
                .min_inner_size(900.0, 600.0)
                .background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled) // the assistant goes on, and gets its pictures, while another window covers this one
                .disable_drag_drop_handler() // else the page never hears of a file dropped on the chat
                .visible(false) // ui/app.js shows it once it has something to show
                // the presenter view is the only second window; its label is in no capability, so it cannot call the app
                .on_new_window(move |url, features| {
                    if !is_presenter(&url, port) { return NewWindowResponse::Deny; }
                    let label = format!("presenter-{}", opened.fetch_add(1, Ordering::Relaxed));
                    let blank = WebviewUrl::External("about:blank".parse().unwrap());
                    match WebviewWindowBuilder::new(&handle, label, blank).window_features(features).title("Presenter view").inner_size(1280.0, 720.0).build() {
                        Ok(window) => NewWindowResponse::Create { window },
                        Err(_) => NewWindowResponse::Deny,
                    }
                });
            #[cfg(target_os = "macos")]
            let window = window.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true)
                .traffic_light_position(tauri::LogicalPosition::new(16.0, 22.0)); // centred in the 44px bar
            window.build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            server_url,
            show_window,
            open_page,
            library::open_folder,
            library::list_files,
            library::read_file,
            library::write_file,
            library::attach_file,
            library::attach_path,
            library::read_attached,
            library::place_attached,
            library::keep_attached,
            library::taken_names,
            library::delete_deck,
            library::save_deck,
            opened::opened_file,
            opened::preview_deck,
            library::keep_version,
            library::restore_version,
            agents::agent_status,
            agents::agent_login,
            agents::agent_models,
            agents::chat,
            agents::chat_stop,
            update::find_update,
            update::download_update,
            update::install_update
        ])
        .build(tauri::generate_context!())
        .expect("Bardi could not start")
        .run(|app, event| {
            // an agent must not keep changing files after the app is closed
            match event {
                #[cfg(target_os = "macos")]
                tauri::RunEvent::Opened { urls } => {
                    if let Some(file) = urls.iter().find_map(|u| u.to_file_path().ok()) { opened::open(app, file); }
                    if let Some(window) = app.get_webview_window("main").filter(|w| w.is_visible().unwrap_or(false)) { let _ = window.unminimize(); let _ = window.set_focus(); }
                }
                tauri::RunEvent::Exit => agents::stop_all(app),
                // a presenter window left open must not keep the app running
                tauri::RunEvent::WindowEvent { label, event: WindowEvent::Destroyed, .. } if label == "main" => app.exit(0),
                _ => {}
            }
        });
}

#[tauri::command]
fn show_window(window: tauri::WebviewWindow) -> tauri::Result<()> {
    window.show()?;
    window.set_focus()
}

/// The app, the decks on this computer and the decks in the store.
fn may_show(url: &tauri::Url, port: u16) -> bool {
    match (url.scheme(), url.host_str().unwrap_or("")) {
        ("tauri", "localhost") | ("http" | "https", "tauri.localhost") | ("https", "bardi-share.bardi-backup.workers.dev") => true,
        ("http", "127.0.0.1") => url.port() == Some(port),
        ("blob" | "data", _) => true, // Export web page saves a blob
        _ => url.as_str() == "about:blank" || url.as_str() == "about:srcdoc",
    }
}

#[test]
fn decks_cannot_leave_for_a_website() {
    let ask = |url: &str| may_show(&url.parse().unwrap(), 4000);
    for yes in ["tauri://localhost", "http://tauri.localhost/", "http://127.0.0.1:4000/decks/a.html#2", "https://bardi-share.bardi-backup.workers.dev/abc/deck", "about:blank"] { assert!(ask(yes), "{yes}"); }
    for no in ["https://example.com/?all=decks", "http://127.0.0.1:4001/", "https://bardi-share.bardi-backup.workers.dev.evil.example/", "file:///etc/passwd", "http://localhost:4000/"] { assert!(!ask(no), "{no}"); }
}

/// The browser may be sent to a sign-in page, the privacy notes, a new report or an assistant's own page, and nowhere else.
fn may_open(url: &tauri::Url) -> bool {
    let host = url.host_str().unwrap_or("");
    url.scheme() == "https" && url.username().is_empty() && url.port().is_none()
        && (host == "accounts.google.com" || host.ends_with(".neon.tech") || url.as_str() == "https://github.com/AGhaith/bardi/blob/main/docs/PRIVACY.md"
            || host == "github.com" && url.path() == "/AGhaith/bardi/issues/new"
            || ["https://code.claude.com/docs/en/setup", "https://learn.chatgpt.com/docs/codex/cli", "https://antigravity.google/docs/cli"].contains(&url.as_str()))
}

#[tauri::command]
fn open_page(url: tauri::Url) -> Result<(), String> {
    if !may_open(&url) { return Err("That page is not one Bardi opens.".into()) }
    let mut open = if cfg!(target_os = "macos") { std::process::Command::new("open") }
        else if cfg!(windows) { let mut c = std::process::Command::new("rundll32"); c.arg("url.dll,FileProtocolHandler"); c }
        else { std::process::Command::new("xdg-open") };
    open.arg(url.as_str()).spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[test]
fn only_sign_in_and_privacy_pages_open_in_the_browser() {
    let ask = |url: &str| may_open(&url.parse().unwrap());
    assert!(ask("https://accounts.google.com/o/oauth2/v2/auth?x=1&y=2"));
    assert!(ask("https://ep-a.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth/sign-in/social/init?x=1"));
    assert!(ask("https://github.com/AGhaith/bardi/blob/main/docs/PRIVACY.md"));
    assert!(ask("https://github.com/AGhaith/bardi/issues/new?title=x"));
    for get in ["https://code.claude.com/docs/en/setup", "https://learn.chatgpt.com/docs/codex/cli", "https://antigravity.google/docs/cli"] { // AGENTS in ui/agents.js
        assert!(ask(get), "{get}");
    }
    for no in ["http://accounts.google.com/", "https://accounts.google.com.evil.example/", "https://evilneon.tech/", "https://a@accounts.google.com/", "https://github.com/other", "https://claude.com/other", "file:///etc/passwd"] {
        assert!(!ask(no), "{no}");
    }
}

fn is_presenter(url: &tauri::Url, port: u16) -> bool {
    url.scheme() == "http" && url.host_str() == Some("127.0.0.1") && url.port() == Some(port)
        && url.path().starts_with("/decks/") && url.query_pairs().any(|(key, _)| key == "presenter")
}

#[test]
fn only_the_presenter_view_may_open_a_window() {
    let ask = |url: &str| is_presenter(&url.parse().unwrap(), 4000);
    assert!(ask("http://127.0.0.1:4000/decks/a.html?presenter=x#2"));
    assert!(!ask("http://127.0.0.1:4000/decks/a.html"));
    assert!(!ask("http://127.0.0.1:4001/decks/a.html?presenter=x"));
    assert!(!ask("https://example.com/decks/a.html?presenter=x"));
}
