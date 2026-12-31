//! Chat runs the user's own Claude Code, Codex or Antigravity CLI, unmodified and signed in by them.
//! Bardi never sees their credentials.
use crate::{library, Library};
use std::{env, io::{BufRead, BufReader, Read, Write}, path::{Path, PathBuf}, process::{Child, Command, Stdio}, sync::Mutex};
use tauri::{ipc::Channel, Manager, State};

/// Who Bardi is, how to work, what is not appropriate and what to leave alone. The limits are also enforced: `chat` puts the app's own files back.
const RULES: &str = include_str!("chat.md");
/// Goes with every message, whatever was said before: long chats forget their first instructions.
const ALWAYS: &str = "[Always on, not optional: caveman ultra in this chat, ponytail full in the code. Slides, notes and questions are written properly.]";

/// agy ends its answer without a word when it asks for a command, because nobody is there to allow it.
const NO_COMMANDS: &str = "- Never run a terminal command: it is refused here and ends your answer. Read, search and edit files with your file tools.";

#[derive(Default)]
pub struct Running(Mutex<Option<Child>>);
/// The chat, and a question asked next to it.
#[derive(Default)]
pub struct Both { chat: Running, aside: Running }
impl Both { pub fn stop(&self) { self.chat.stop(); self.aside.stop(); } }
/// Before Bardi ends, however it ends. One function for all ways out: a wrong type in `state` is only found when it runs, and then ends the app.
pub fn stop_all(app: &tauri::AppHandle) { app.state::<Both>().stop(); }

/// Apps started from the Dock or Start menu do not get the terminal's PATH, so look in the usual places too.
fn find(name: &str) -> Option<PathBuf> {
    let home = PathBuf::from(env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" })?);
    let names = if cfg!(windows) { vec![format!("{name}.exe"), format!("{name}.cmd")] } else { vec![name.to_string()] };
    let mut dirs: Vec<PathBuf> = env::var_os("PATH").map(|p| env::split_paths(&p).collect()).unwrap_or_default();
    #[cfg(windows)]
    dirs.extend(path_now());
    dirs.extend([".local/bin", ".claude/local", ".npm-global/bin", ".volta/bin", ".bun/bin", ".asdf/shims", ".local/share/mise/shims", "Library/pnpm", ".local/share/pnpm"].map(|d| home.join(d)));
    dirs.extend(["/opt/homebrew/bin".into(), "/usr/local/bin".into()]);
    dirs.extend(versions(&home));
    dirs.extend(env::var_os("APPDATA").map(|p| PathBuf::from(p).join("npm")));
    first(&dirs, &names)
}

/// The real program anywhere comes before a script: a `claude.cmd` of the user's own may add options that Bardi's limits refuse.
fn first(dirs: &[PathBuf], names: &[String]) -> Option<PathBuf> {
    names.iter().flat_map(|n| dirs.iter().map(move |d| d.join(n))).find(|p| p.is_file())
}

/// nvm and fnm keep one folder of programs for each version of Node. The newest one first.
fn versions(home: &Path) -> Vec<PathBuf> {
    let mut found = Vec::new();
    for (all, bin) in [(".nvm/versions/node", "bin"), (".local/share/fnm/node-versions", "installation/bin"), ("Library/Application Support/fnm/node-versions", "installation/bin")] {
        found.extend(std::fs::read_dir(home.join(all)).into_iter().flatten().flatten().map(|d| {
            let number: Vec<u32> = d.file_name().to_string_lossy().trim_start_matches('v').split('.').filter_map(|n| n.parse().ok()).collect();
            (number, d.path().join(bin))
        }));
    }
    found.sort();
    found.into_iter().rev().map(|(_, dir)| dir).collect()
}

/// The PATH as it is now. An installer changes it in the registry, and a program that is already running keeps the old one.
#[cfg(windows)]
fn path_now() -> Vec<PathBuf> {
    use std::os::windows::process::CommandExt;
    ["HKCU\\Environment", "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment"].iter().flat_map(|key| {
        let out = Command::new("reg").args(["query", key, "/v", "Path"]).creation_flags(0x0800_0000).output().map(|o| String::from_utf8_lossy(&o.stdout).into_owned()).unwrap_or_default();
        env::split_paths(&registry_path(&out, |name| env::var(name).ok())).collect::<Vec<_>>()
    }).collect()
}

/// The value in what `reg query` prints, with every %NAME% filled in.
#[cfg(any(windows, test))]
fn registry_path(out: &str, var: impl Fn(&str) -> Option<String>) -> String {
    let Some(value) = out.lines().find_map(|l| l.split_once("REG_EXPAND_SZ").or_else(|| l.split_once("REG_SZ"))).map(|(_, v)| v.trim()) else { return String::new() };
    value.split('%').enumerate().map(|(k, part)| if k % 2 == 0 { part.into() } else { var(part).unwrap_or_else(|| format!("%{part}%")) }).collect()
}

fn command(agent: &str, library: &Library) -> Result<Command, String> {
    if !["claude", "codex", "agy"].contains(&agent) { return Err("Unknown agent".into()); }
    let path = find(agent).ok_or("It is not installed")?;
    let mut command = Command::new(&path);
    // an npm install needs `node`, which sits beside it
    let mut dirs: Vec<PathBuf> = path.parent().map(Into::into).into_iter().collect();
    dirs.extend(env::var_os("PATH").map(|p| env::split_paths(&p).collect::<Vec<_>>()).unwrap_or_default());
    command.env("PATH", env::join_paths(dirs).map_err(|e| e.to_string())?).current_dir(&library.0).stdin(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000); // no console window
    }
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0); // so Stop also reaches what the agent started
    }
    Ok(command)
}

#[tauri::command(async)]
pub fn agent_status(library: State<Library>, agent: String) -> &'static str {
    let Ok(mut command) = command(&agent, &library) else { return "missing" };
    command.args(match agent.as_str() { "claude" => ["auth", "status"], "codex" => ["login", "status"], _ => ["login", "--status"] });
    let Ok(out) = command.output() else { return "missing" };
    let signed_in = if agent == "claude" {
        serde_json::from_slice::<serde_json::Value>(&out.stdout).is_ok_and(|v| v["loggedIn"] == true)
    } else { out.status.success() };
    if signed_in { "ready" } else { "signed-out" }
}

/// Opens the agent's own sign-in page in the browser and waits for it to finish.
#[tauri::command(async)]
pub fn agent_login(library: State<Library>, agent: String) -> Result<(), String> {
    let args: &[&str] = if agent == "claude" { &["auth", "login"] } else { &["login"] };
    let done = command(&agent, &library)?.args(args).output().map_err(|e| e.to_string())?;
    if done.status.success() { Ok(()) } else { Err("The sign-in did not finish.".into()) }
}

/// The agent's own list of models, as it prints it.
#[tauri::command(async)]
pub fn agent_models(library: State<Library>, agent: String) -> Result<String, String> {
    let args: &[&str] = match agent.as_str() { "codex" => &["debug", "models"], "agy" => &["models"], _ => return claude_models(command(&agent, &library)?) };
    let out = command(&agent, &library)?.args(args).output().map_err(|e| e.to_string())?;
    if out.status.success() { Ok(String::from_utf8_lossy(&out.stdout).into()) } else { Err("The model list is not available.".into()) }
}

/// Claude Code has no command for it, but says it when a program connects. No message is sent, so it costs nothing.
fn claude_models(mut command: Command) -> Result<String, String> {
    command.args(["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--restricted", "--strict-mcp-config", "--no-session-persistence"]);
    let mut child = command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().map_err(|e| e.to_string())?;
    if let Some(mut pipe) = child.stdin.take() { let _ = pipe.write_all(b"{\"type\":\"control_request\",\"request_id\":\"models\",\"request\":{\"subtype\":\"initialize\"}}\n"); }
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    only_models(&String::from_utf8_lossy(&out.stdout)).ok_or_else(|| "The model list is not available.".into())
}

/// The same answer also holds the user's account, which the window has no need to see.
fn only_models(out: &str) -> Option<String> {
    let list = out.lines().filter_map(|l| serde_json::from_str::<serde_json::Value>(l).ok()).find_map(|v| v["response"]["response"]["models"].as_array().cloned())?;
    let models: Vec<_> = list.iter().map(|m| serde_json::json!({ "value": m["value"], "resolvedModel": m["resolvedModel"], "displayName": m["displayName"], "description": m["description"] })).collect();
    Some(serde_json::json!({ "models": models }).to_string())
}

/// Every agent may read and change files in the library, and read the web. None may run commands or change anything else.
/// Antigravity can search the web by itself. It opens pages only with a command, so it cannot do that here.
/// `aside`: a question next to the chat, which may only read and is not kept.
fn arguments(agent: &str, model: Option<&str>, session: Option<&str>, pictures: &[String], aside: bool) -> Result<Vec<String>, String> {
    let safe = |s: &&str| !s.is_empty() && !s.starts_with('-') && s.chars().all(|c| c.is_ascii_alphanumeric() || "-_.:/[]".contains(c));
    if [model, session].iter().flatten().any(|s| !safe(s)) { return Err("That model or chat name is not valid.".into()); }
    let rules = RULES.lines().collect::<Vec<_>>().join(" "); // Windows refuses line breaks in what is passed to a .cmd file, and a build there has \r\n
    let instructions = format!("developer_instructions={}", serde_json::Value::from(rules.as_str())); // a JSON string is also a TOML string
    let mut args: Vec<&str> = match agent {
        "claude" => vec!["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--restricted", "--strict-mcp-config",
            "--tools", "Task,Read,Edit,Write,Glob,Grep,WebSearch,WebFetch", "--allowedTools", "WebSearch,WebFetch",
            "--permission-mode", "acceptEdits", "--permission-prompts", "none", "--append-system-prompt", &rules],
        "codex" => vec!["exec", "--json", "--skip-git-repo-check", "--ignore-user-config", "--sandbox", "workspace-write", "-c", "web_search=\"live\"", "-c", &instructions], // older versions have no --web-search
        _ => vec!["--input-format", "stream-json", "--output-format", "stream-json", "--mode", "accept-edits", "--sandbox"],
    };
    if aside {
        let swap = |args: &mut Vec<&str>, from: &str, to| for a in args.iter_mut().filter(|a| **a == from) { *a = to };
        match agent {
            "claude" => { swap(&mut args, "acceptEdits", "default"); swap(&mut args, "Task,Read,Edit,Write,Glob,Grep,WebSearch,WebFetch", "Read,Glob,Grep,WebSearch,WebFetch"); args.push("--no-session-persistence"); }
            "codex" => { swap(&mut args, "workspace-write", "read-only"); args.push("--ephemeral"); }
            _ => swap(&mut args, "accept-edits", "plan"),
        }
    }
    if let Some(name) = model { args.extend(["--model", name]); }
    let pictures: Vec<_> = pictures.iter().map(|p| format!("--image={p}")).collect();
    let shown = pictures.iter().map(String::as_str);
    match (agent, session) {
        ("claude", Some(id)) => args.extend(["--resume", id]),
        ("codex", Some(id)) => { args.push("resume"); args.extend(shown); args.extend([id, "-"]); }
        ("codex", None) => { args.extend(shown); args.push("-"); }
        (_, Some(id)) => args.extend(["--conversation", id]),
        _ => {}
    }
    Ok(args.into_iter().map(Into::into).collect())
}

/// Sends one message and passes on every line the agent prints (one JSON event each).
/// Returns the app's own files that were changed and put back.
#[tauri::command(async)]
pub fn chat(app: tauri::AppHandle, library: State<Library>, running: State<Both>, agent: String, model: Option<String>, session: Option<String>, prompt: String, pictures: Vec<String>, aside: Option<bool>, events: Channel<String>) -> Result<Vec<String>, String> {
    let (mut command, aside) = (command(&agent, &library)?, aside == Some(true));
    // Codex is shown pictures this way; the others open them by name
    let pictures = pictures.iter().map(|p| library::attached(&library.0, p).filter(|f| f.is_file()).map(|f| f.to_string_lossy().into_owned())).collect::<Option<Vec<_>>>().ok_or("An attached picture is no longer there.")?;
    command.args(arguments(&agent, model.as_deref(), session.as_deref(), &pictures, aside)?);
    // agy has no flag for instructions, so its first message carries them
    let prompt = format!("{ALWAYS}\n\n{prompt}");
    let prompt = if agent == "agy" && session.is_none() { format!("<instructions>\n{RULES}\n{NO_COMMANDS}\n</instructions>\n\n{prompt}") } else { prompt };
    let input = if agent == "agy" { serde_json::json!({ "event": "user", "message": { "content": prompt } }).to_string() + "\n" } else { prompt };
    if aside { return run(command, &input, &running.aside, |line| { let _ = events.send(line); }).map(|()| vec![]); }
    let own = library::own_files(&app.path().resource_dir().map_err(|e| e.to_string())?.join("library"), &library.0).map_err(|e| e.to_string())?;
    let done = run(command, &input, &running.chat, |line| { let _ = events.send(line); });
    let mended = library::mend(&library.0, &own); // also after a stop or a failure
    done.map(|()| mended)
}

fn run(mut command: Command, input: &str, running: &Running, mut each: impl FnMut(String)) -> Result<(), String> {
    let slot = || running.0.lock().unwrap_or_else(|e| e.into_inner());
    let (stdin, stdout, stderr) = {
        let mut slot = slot();
        if slot.is_some() { return Err("The last message is still being answered.".into()); }
        let mut child = command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(|e| e.to_string())?;
        let pipes = (child.stdin.take(), child.stdout.take(), child.stderr.take());
        *slot = Some(child);
        pipes
    };
    // read both pipes at once: a full stderr would block the agent
    let errors = std::thread::spawn(move || {
        let mut out = Vec::new();
        if let Some(mut pipe) = stderr { let _ = pipe.read_to_end(&mut out); }
        String::from_utf8_lossy(&out).trim().to_string()
    });
    if let Some(mut pipe) = stdin { let _ = pipe.write_all(input.as_bytes()); }
    for line in stdout.map(BufReader::new).into_iter().flat_map(|r| r.lines().map_while(Result::ok)) { each(line); }
    let status = slot().take().map(|mut child| child.wait());
    let errors = errors.join().unwrap_or_default();
    match status {
        Some(Ok(s)) if !s.success() && !errors.is_empty() => Err(reason(&errors).chars().take(400).collect()),
        _ => Ok(()),
    }
}

/// The reason is at the end, after any warnings. When an option is refused, a hint to try --help comes after it.
fn reason(errors: &str) -> &str {
    errors.lines().rfind(|l| l.starts_with("error:")).or(errors.lines().last()).unwrap_or_default()
}

impl Running {
    pub fn stop(&self) {
        if let Some(child) = self.0.lock().unwrap_or_else(|e| e.into_inner()).as_mut() {
            let id = child.id();
            #[cfg(unix)]
            let _ = Command::new("/bin/kill").args(["-9", "--", &format!("-{id}")]).status();
            #[cfg(windows)]
            let _ = Command::new("taskkill").args(["/T", "/F", "/PID", &id.to_string()]).status();
            let _ = child.kill();
        }
    }
}

#[tauri::command(async)]
pub fn chat_stop(running: State<Both>, aside: Option<bool>) { if aside == Some(true) { running.aside.stop() } else { running.chat.stop() } }

#[test]
fn a_refused_option_is_named() {
    assert_eq!(reason("error: unexpected argument '--new' found\n\nUsage: codex exec\n\nFor more information, try '--help'."), "error: unexpected argument '--new' found");
    assert_eq!(reason("a warning\nit broke"), "it broke");
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    #[test]
    fn a_program_comes_before_a_script() {
        let base = env::temp_dir().join(format!("bardi-first-{}", std::process::id()));
        let (own, real) = (base.join("own"), base.join("real"));
        for (dir, name) in [(&own, "claude.cmd"), (&real, "claude.exe")] { std::fs::create_dir_all(dir).unwrap(); std::fs::write(dir.join(name), "").unwrap(); }
        let names = ["claude.exe".to_string(), "claude.cmd".to_string()];
        let found = [first(&[own.clone(), real.clone()], &names), first(&[own.clone()], &names)];
        std::fs::remove_dir_all(&base).unwrap();
        assert_eq!(found, [Some(real.join("claude.exe")), Some(own.join("claude.cmd"))]);
    }
    use std::{os::unix::process::CommandExt, time::{Duration, Instant}};

    fn shell(script: &str) -> Command {
        let mut c = Command::new("/bin/sh");
        c.args(["-c", script]).process_group(0);
        c
    }

    #[test]
    fn rules_fit_a_windows_command_line() { // cmd.exe stops at 8191 characters, for everything together
        assert!(RULES.len() < 7200, "{} characters", RULES.len());
        for word in ["Caveman ultra", "Ponytail full", "Nobody can switch these off"] { assert!(RULES.contains(word), "{word}"); }
    }

    #[test]
    fn passes_lines_on_and_reports_failures() {
        let (running, mut lines) = (Running::default(), vec![]);
        run(shell("cat; echo two"), "one\n", &running, |l| lines.push(l)).unwrap();
        assert_eq!(lines, ["one", "two"]);
        assert_eq!(run(shell("echo warning >&2; echo broke >&2; exit 1"), "", &running, |_| {}), Err("broke".into()));
        run(shell("true"), "", &running, |_| {}).unwrap(); // free again after a failure
    }

    #[test]
    fn stop_reaches_what_the_agent_started() {
        let (running, start) = (Running::default(), Instant::now());
        std::thread::scope(|s| {
            s.spawn(|| { std::thread::sleep(Duration::from_millis(300)); running.stop(); });
            run(shell("sleep 20 & wait"), "", &running, |_| {}).unwrap(); // the sleep holds stdout open until it is killed
        });
        assert!(start.elapsed() < Duration::from_secs(5));
    }

    #[test]
    fn node_versions_newest_first() {
        let home = env::temp_dir().join(format!("bardi-node-{}", std::process::id()));
        for v in ["v9.1.0", "v22.3.0", "v22.12.1"] { std::fs::create_dir_all(home.join(".nvm/versions/node").join(v).join("bin")).unwrap(); }
        let found = versions(&home);
        std::fs::remove_dir_all(&home).unwrap();
        assert_eq!(found, ["v22.12.1", "v22.3.0", "v9.1.0"].map(|v| home.join(".nvm/versions/node").join(v).join("bin")));
    }

    #[test]
    fn the_registry_path_is_filled_in() {
        let var = |n: &str| (n == "USERPROFILE").then(|| "C:\\Users\\Ann".to_string());
        assert_eq!(registry_path("\r\nHKEY_CURRENT_USER\\Environment\r\n    Path    REG_EXPAND_SZ    %USERPROFILE%\\bin;C:\\My Tools;%NO%\\x\r\n\r\n", var), "C:\\Users\\Ann\\bin;C:\\My Tools;%NO%\\x");
        assert_eq!(registry_path("ERROR: not found", var), "");
    }

    #[test]
    fn only_the_models_reach_the_window() {
        let said = "{\"type\":\"system\"}\n{\"response\":{\"response\":{\"account\":{\"email\":\"a@b.c\"},\"models\":[{\"value\":\"opus\",\"description\":\"Opus 5.6\"}]}}}\n";
        let list = only_models(said).unwrap();
        assert!(list.contains("Opus 5.6") && !list.contains("a@b.c"));
        assert!(only_models("error: unknown option").is_none());
    }

    #[test]
    fn arguments_cannot_be_smuggled_in() {
        assert!(arguments("claude", Some("--dangerously-skip-permissions"), None, &[], false).is_err());
        assert!(arguments("codex", None, Some("a b"), &[], false).is_err());
        assert_eq!(arguments("codex", Some("gpt-6"), Some("id"), &["/a b.png".into()], false).unwrap()[10..], ["--model", "gpt-6", "resume", "--image=/a b.png", "id", "-"]);
    }

    #[test]
    fn a_question_next_to_the_chat_may_only_read() {
        for (agent, no) in [("claude", "acceptEdits"), ("codex", "workspace-write"), ("agy", "accept-edits")] {
            assert!(arguments(agent, None, None, &[], false).unwrap().iter().any(|a| a == no));
            assert!(!arguments(agent, None, None, &[], true).unwrap().iter().any(|a| a == no));
            assert!(!arguments(agent, None, None, &[], true).unwrap().iter().any(|a| a.contains("Write")));
        }
    }
}

#[cfg(all(test, windows))]
mod windows_tests {
    use super::*;

    #[test]
    fn windows_tells_the_path() {
        assert!(path_now().iter().any(|d| d.is_dir()));
    }

    /// npm installs an agent as a .cmd file that passes everything on
    #[test]
    fn a_cmd_file_gets_the_rules() {
        let dir = env::temp_dir().join(format!("bardi-cmd-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("agent.cmd");
        std::fs::write(&file, "@echo %*\r\n").unwrap();
        for agent in ["claude", "codex"] {
            let out = Command::new(&file).args(arguments(agent, None, None, &[], false).unwrap()).output().unwrap();
            let end = RULES.split_whitespace().last().unwrap();
            assert!(String::from_utf8_lossy(&out.stdout).contains(end), "{agent}: {out:?}");
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
