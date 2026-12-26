//! Chat runs the user's own Claude Code, unmodified and signed in by them. Bardi never sees their credentials.
use crate::Library;
use std::{env, io::{BufRead, BufReader, Read, Write}, path::PathBuf, process::{Child, Command, Stdio}, sync::Mutex};
use tauri::{ipc::Channel, State};

#[derive(Default)]
pub struct Running(Mutex<Option<Child>>);

/// Apps started from the Dock or Start menu do not get the terminal's PATH, so look in the usual places too.
fn find() -> Option<PathBuf> {
    let home = PathBuf::from(env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" })?);
    let names: &[&str] = if cfg!(windows) { &["claude.exe", "claude.cmd"] } else { &["claude"] };
    let mut dirs: Vec<PathBuf> = env::var_os("PATH").map(|p| env::split_paths(&p).collect()).unwrap_or_default();
    dirs.extend([home.join(".local/bin"), home.join(".claude/local"), home.join(".npm-global/bin"), "/opt/homebrew/bin".into(), "/usr/local/bin".into()]);
    dirs.extend(env::var_os("APPDATA").map(|p| PathBuf::from(p).join("npm")));
    dirs.iter().flat_map(|d| names.iter().map(move |n| d.join(n))).find(|p| p.is_file())
}

fn command(library: &Library) -> Result<Command, String> {
    let path = find().ok_or("Claude Code is not installed")?;
    let mut command = Command::new(&path);
    // an npm install needs `node`, which sits beside it
    let mut dirs: Vec<PathBuf> = path.parent().map(Into::into).into_iter().collect();
    dirs.extend(env::var_os("PATH").map(|p| env::split_paths(&p).collect::<Vec<_>>()).unwrap_or_default());
    command.env("PATH", env::join_paths(dirs).map_err(|e| e.to_string())?).current_dir(&library.0);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000); // no console window
    }
    Ok(command)
}

#[tauri::command(async)]
pub fn claude_status(library: State<Library>) -> &'static str {
    let Ok(mut command) = command(&library) else { return "missing" };
    let signed_in = command.args(["auth", "status"]).stdin(Stdio::null()).output().ok()
        .and_then(|o| serde_json::from_slice::<serde_json::Value>(&o.stdout).ok())
        .is_some_and(|v| v["loggedIn"] == true);
    if signed_in { "ready" } else { "signed-out" }
}

/// Opens Anthropic's own sign-in page in the browser and waits for it to finish.
#[tauri::command(async)]
pub fn claude_login(library: State<Library>) -> Result<(), String> {
    let done = command(&library)?.args(["auth", "login"]).stdin(Stdio::null()).output().map_err(|e| e.to_string())?;
    if done.status.success() { Ok(()) } else { Err("The sign-in did not finish.".into()) }
}

/// Sends one message and passes on every line Claude Code prints (one JSON event each).
#[tauri::command(async)]
pub fn chat(library: State<Library>, running: State<Running>, prompt: String, session: Option<String>, events: Channel<String>) -> Result<(), String> {
    let mut command = command(&library)?;
    // restricted: no shell, no web, no files outside the library
    command.args(["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--restricted", "--strict-mcp-config",
        "--permission-mode", "acceptEdits", "--permission-prompts", "none"]);
    if let Some(id) = session { command.args(["--resume", &id]); }
    let mut child = command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(|e| e.to_string())?;
    let (stdin, stdout, stderr) = (child.stdin.take(), child.stdout.take(), child.stderr.take());
    {
        let mut slot = running.0.lock().unwrap_or_else(|e| e.into_inner());
        if slot.is_some() {
            let _ = child.kill();
            let _ = child.wait();
            return Err("Claude is still working on the last message.".into());
        }
        *slot = Some(child);
    }
    // read both pipes at once: a full stderr would block Claude Code
    let errors = std::thread::spawn(move || {
        let mut out = String::new();
        if let Some(mut pipe) = stderr { let _ = pipe.read_to_string(&mut out); }
        out
    });
    if let Some(mut pipe) = stdin { let _ = pipe.write_all(prompt.as_bytes()); }
    for line in stdout.map(BufReader::new).into_iter().flat_map(|r| r.lines().map_while(Result::ok)) {
        let _ = events.send(line);
    }
    let child = running.0.lock().unwrap_or_else(|e| e.into_inner()).take();
    let status = child.map(|mut c| c.wait());
    let errors = errors.join().unwrap_or_default();
    match status {
        Some(Ok(s)) if !s.success() && !errors.trim().is_empty() => Err(errors.trim().chars().take(400).collect()),
        _ => Ok(()),
    }
}

#[tauri::command]
pub fn chat_stop(running: State<Running>) {
    if let Some(child) = running.0.lock().unwrap_or_else(|e| e.into_inner()).as_mut() { let _ = child.kill(); }
}
