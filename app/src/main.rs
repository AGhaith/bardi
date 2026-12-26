#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod agents;
mod library;
mod server;

use std::path::PathBuf;
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

pub struct Library(pub PathBuf);
struct Port(u16);

#[tauri::command]
fn server_url(port: tauri::State<Port>) -> String {
    format!("http://127.0.0.1:{}/", port.0)
}

fn main() {
    tauri::Builder::default()
        .manage(agents::Running::default())
        .setup(|app| {
            let root = std::env::var_os("BARDI_HOME")
                .map(PathBuf::from)
                .unwrap_or(app.path().home_dir()?.join("Bardi"));
            library::prepare(&app.path().resource_dir()?.join("library"), &root)?;
            let port = server::start(root.clone())?;
            app.manage(Port(port));
            app.manage(Library(root));

            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .title("Bardi")
                .inner_size(1440.0, 900.0)
                .min_inner_size(900.0, 600.0)
                .visible(false); // ui/app.js shows it once it has something to show
            #[cfg(target_os = "macos")]
            let window = window.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true)
                .traffic_light_position(tauri::LogicalPosition::new(16.0, 22.0)); // centred in the 44px bar
            window.build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            server_url,
            show_window,
            library::open_folder,
            library::list_files,
            library::read_file,
            library::write_file,
            library::keep_version,
            library::restore_version,
            agents::agent_status,
            agents::agent_login,
            agents::agent_models,
            agents::chat,
            agents::chat_stop
        ])
        .build(tauri::generate_context!())
        .expect("Bardi could not start")
        .run(|app, event| {
            // an agent must not keep changing files after the app is closed
            if let tauri::RunEvent::Exit = event { app.state::<agents::Running>().stop(); }
        });
}

#[tauri::command]
fn show_window(window: tauri::WebviewWindow) -> tauri::Result<()> {
    window.show()?;
    window.set_focus()
}
