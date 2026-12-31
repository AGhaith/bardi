//! The same small server as serve.py: shows the library and lets the editor save into existing decks.
use std::{fs, io::{self, Read, Seek}, path::{Component, Path, PathBuf}, sync::Mutex, thread, time::{Duration, UNIX_EPOCH}};
use tiny_http::{Header, Method, Request, Response, Server};

/// Browser storage (theme, drafts) belongs to an address, so the port should stay the same between starts.
const PORT: u16 = 8767;
static SAVING: Mutex<()> = Mutex::new(());

pub fn start(root: PathBuf, signed_in: impl Fn(&str) + Send + Sync + 'static) -> io::Result<u16> {
    let server = Server::http(("127.0.0.1", PORT)).or_else(|_| Server::http(("127.0.0.1", 0))).map_err(io::Error::other)?;
    let port = server.server_addr().to_ip().ok_or_else(|| io::Error::other("no address"))?.port();
    let (server, signed_in) = (std::sync::Arc::new(server), std::sync::Arc::new(signed_in));
    for _ in 0..4 {
        let (server, root, signed_in) = (server.clone(), root.clone(), signed_in.clone());
        thread::spawn(move || while let Ok(request) = server.recv() {
            let _ = answer(request, &root, port, &*signed_in);
        });
    }
    Ok(port)
}

fn header(name: &str, value: &str) -> Header {
    Header::from_bytes(name, value).expect("header is plain ASCII")
}

fn asked<'a>(request: &'a Request, name: &'static str) -> Option<&'a str> {
    request.headers().iter().find(|h| h.field.equiv(name)).map(|h| h.value.as_str())
}

fn etag(path: &Path) -> io::Result<String> {
    let meta = fs::metadata(path)?;
    let time = meta.modified()?.duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos();
    Ok(format!("\"{:x}-{:x}\"", time, meta.len()))
}

pub fn decode(path: &str) -> Option<String> {
    let (bytes, mut out, mut k) = (path.as_bytes(), Vec::new(), 0);
    while k < bytes.len() {
        if bytes[k] == b'%' {
            out.push(u8::from_str_radix(path.get(k + 1..k + 3)?, 16).ok()?);
            k += 3;
        } else {
            out.push(bytes[k]);
            k += 1;
        }
    }
    String::from_utf8(out).ok()
}

/// The file a URL names, or None if it points outside the library or at something hidden.
pub fn resolve(root: &Path, url: &str) -> Option<PathBuf> {
    let path = decode(url.split(['?', '#']).next()?)?;
    let path = path.trim_start_matches('/');
    let path = Path::new(if path.is_empty() { "index.html" } else { path });
    let plain = path.components().all(|c| matches!(c, Component::Normal(n) if !n.to_string_lossy().starts_with('.')));
    let file = root.join(path);
    // canonicalize follows links, so a link cannot lead out of the library either
    (plain && file.canonicalize().ok()?.starts_with(root.canonicalize().ok()?) && file.is_file()).then_some(file)
}

pub fn is_deck(root: &Path, file: &Path) -> bool {
    file.parent() == Some(&root.join("decks")) && file.extension().is_some_and(|e| e == "html")
}

fn mime(file: &Path) -> &'static str {
    match file.extension().and_then(|e| e.to_str()).unwrap_or("") {
        "html" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "woff2" => "font/woff2",
        "avif" => "image/avif",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "mp4" | "m4v" => "video/mp4",
        "mov" => "video/quicktime",
        "webm" => "video/webm",
        "mp3" => "audio/mpeg",
        "m4a" => "audio/mp4",
        "wav" => "audio/wav",
        "ogg" => "audio/ogg",
        "json" => "application/json",
        _ => "application/octet-stream",
    }
}

/// The first and last byte a header like `bytes=100-`, `bytes=0-99` or `bytes=-100` asks for. Err: nothing there.
fn part(range: Option<&str>, len: u64) -> Result<Option<(u64, u64)>, ()> {
    let Some((from, to)) = range.and_then(|r| r.strip_prefix("bytes=")).and_then(|r| r.split_once('-')) else { return Ok(None) };
    let (from, to) = match (from.parse::<u64>(), to.parse::<u64>()) {
        (Ok(from), Ok(to)) if from <= to => (from, to.min(len.saturating_sub(1))),
        (Ok(from), Err(_)) if to.is_empty() => (from, len.saturating_sub(1)),
        (Err(_), Ok(last)) if from.is_empty() => (len.saturating_sub(last), len.saturating_sub(1)),
        _ => return Ok(None), // several parts, or nonsense: the whole file is a right answer too
    };
    if from >= len || from > to { Err(()) } else { Ok(Some((from, to))) }
}

/// Videos and sounds are read from the disk as they play, and a player can ask for any part: jumping needs it.
fn media(request: Request, file: &Path, kind: &str) -> io::Result<()> {
    let mut source = fs::File::open(file)?;
    let len = source.metadata()?.len();
    let common = vec![header("Content-Type", kind), header("Cache-Control", "no-store"), header("Accept-Ranges", "bytes"), header("Content-Security-Policy", RULES)];
    let Ok(range) = part(asked(&request, "Range"), len) else {
        return request.respond(Response::empty(416).with_header(header("Content-Range", &format!("bytes */{len}"))));
    };
    let (from, to) = range.unwrap_or((0, len.saturating_sub(1)));
    source.seek(io::SeekFrom::Start(from))?;
    let size = if len == 0 { 0 } else { to - from + 1 };
    let mut response = Response::new((if range.is_some() { 206 } else { 200 }).into(), common, source.take(size), Some(size as usize), None).with_chunked_threshold(usize::MAX);
    if range.is_some() { response.add_header(header("Content-Range", &format!("bytes {from}-{to}/{len}"))) }
    request.respond(response)
}

/// A deck can run any script, so a page from here may load and talk to this server only: a deck from somebody else
/// cannot send the other decks away.
const RULES: &str = "default-src 'self' data: blob: 'unsafe-inline'; object-src 'none'; form-action 'none'; base-uri 'self'";

/// A deck file from somebody else, before it is added. It gets Bardi's engine and its own content, and nothing else here.
pub static PREVIEW: Mutex<Vec<u8>> = Mutex::new(Vec::new());
fn preview_rules(port: u16) -> String {
    format!("default-src data: blob: 'unsafe-inline' http://127.0.0.1:{port}/engine/; connect-src data: blob:; object-src 'none'; form-action 'none'; base-uri 'none'; sandbox allow-scripts")
}

/// What the browser shows once Google sends the person back. The app decides whether the sign-in was real.
const SIGNED_IN: &str = r#"<!doctype html><html lang="en"><meta charset="utf-8"><title>Bardi</title><style>:root{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-content:center;text-align:center;font:400 18px/1.5 system-ui,sans-serif;background:light-dark(#fdfcf9,#151513);color:light-dark(#191917,#fdfcf9)}h1{font-size:40px;line-height:1.1;margin:0 0 8px}p{margin:0}</style><h1>Back to Bardi</h1><p>You can close this tab. The app takes it from here.</p></html>"#;

fn answer(mut request: Request, root: &Path, port: u16, signed_in: &dyn Fn(&str)) -> io::Result<()> {
    let fail = |request: Request, code: u16, why: &str| request.respond(Response::from_string(why).with_status_code(code));
    // a website that points its own domain at 127.0.0.1 must not be able to read or write decks
    let hosts = [format!("127.0.0.1:{port}"), format!("localhost:{port}")];
    if !asked(&request, "Host").is_some_and(|h| hosts.iter().any(|ok| ok == h)) {
        return fail(request, 403, "Open Bardi through the app");
    }
    if let (Method::Get, Some(query)) = (request.method(), request.url().strip_prefix("/signed-in?")) {
        signed_in(query);
        return request.respond(Response::from_string(SIGNED_IN).with_header(header("Content-Type", "text/html; charset=utf-8")).with_header(header("Cache-Control", "no-store")));
    }
    if let (Method::Get, "/opened/deck") = (request.method(), request.url().split('?').next().unwrap_or("")) {
        let body = PREVIEW.lock().unwrap_or_else(|e| e.into_inner()).clone();
        return request.respond(Response::from_data(body).with_header(header("Content-Type", "text/html; charset=utf-8"))
            .with_header(header("Cache-Control", "no-store")).with_header(header("Content-Security-Policy", &preview_rules(port))));
    }
    let Some(file) = resolve(root, request.url()) else { return fail(request, 404, "Not found") };
    match request.method() {
        Method::Get | Method::Head if mime(&file).starts_with("video/") || mime(&file).starts_with("audio/") => {
            // a paused video keeps its connection open, so it must not hold one of the few threads that answer everything else
            thread::spawn(move || media(request, &file, mime(&file)));
            Ok(())
        }
        Method::Get | Method::Head => {
            // the version first: assistants write without the lock, and new content with an old version only costs a refused save,
            // while old content with the new version would be saved over what they wrote
            let (version, body) = {
                let _guard = SAVING.lock().unwrap_or_else(|e| e.into_inner());
                (etag(&file)?, fs::read(&file)?)
            };
            let kind = mime(&file);
            // an SVG opened as a page could run a script
            let rules = if kind == "image/svg+xml" { format!("{RULES}; sandbox") } else { RULES.into() };
            let mut response = Response::from_data(body)
                .with_header(header("Content-Type", kind))
                .with_header(header("Cache-Control", "no-store"))
                .with_header(header("Content-Security-Policy", &rules))
                .with_header(header("ETag", &version));
            // the preview has no address of its own, and fonts are only given to pages that are let in
            if file.starts_with(root.join("engine")) { response.add_header(header("Access-Control-Allow-Origin", "*")) }
            request.respond(response)
        }
        Method::Put if is_deck(root, &file) => {
            let mut body = Vec::new();
            request.as_reader().read_to_end(&mut body)?;
            // the page was closed while it sent this: half a deck must not replace a whole one
            if request.body_length().is_some_and(|all| body.len() < all) { return fail(request, 400, "Only a part of the deck arrived") }
            let saved = patiently(|| {
                let _guard = SAVING.lock().unwrap_or_else(|e| e.into_inner());
                // looked at before every try: whoever had the deck open may have changed it
                if asked(&request, "If-Match") != Some(&etag(&file)?) { return Ok(None) }
                replace(&file, &body)?;
                etag(&file).map(Some)
            });
            match saved {
                Ok(Some(version)) => request.respond(Response::empty(204).with_header(header("ETag", &version))),
                Ok(None) => fail(request, 412, "The deck changed outside this tab"),
                Err(why) if is_held(&why) => fail(request, 423, "The deck is open in another program or read-only"),
                Err(why) if why.kind() == io::ErrorKind::StorageFull => fail(request, 507, "The disk is full"),
                Err(why) => Err(why),
            }
        }
        _ => fail(request, 403, "Only existing decks/*.html files can be saved"),
    }
}

/// All or nothing: a crash never leaves half a file.
fn replace(file: &Path, body: &[u8]) -> io::Result<()> {
    let mut tmp = file.as_os_str().to_owned();
    tmp.push(".tmp");
    let done = fs::write(&tmp, body).and_then(|_| fs::rename(&tmp, file));
    if done.is_err() { let _ = fs::remove_file(&tmp); }
    done
}

/// Another program has the file open, or it may not be written. Windows has a second error for the first (32, a sharing violation).
fn is_held(why: &io::Error) -> bool {
    why.kind() == io::ErrorKind::PermissionDenied || cfg!(windows) && why.raw_os_error() == Some(32)
}

/// On Windows a file that another program has open often cannot be replaced, mostly only for a moment. Tries for a second.
fn patiently<T>(mut save: impl FnMut() -> io::Result<T>) -> io::Result<T> {
    for wait in [100, 200, 300, 400] {
        match save() {
            Err(why) if is_held(&why) => thread::sleep(Duration::from_millis(wait)),
            done => return done,
        }
    }
    save()
}

pub fn save(file: &Path, body: &[u8]) -> io::Result<()> {
    patiently(|| {
        let _guard = SAVING.lock().unwrap_or_else(|e| e.into_inner()); // not held while waiting, so everything else goes on
        replace(file, body)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn ask(port: u16, text: &str) -> String {
        let mut stream = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
        stream.write_all(text.as_bytes()).unwrap();
        let mut out = String::new();
        stream.read_to_string(&mut out).unwrap();
        out
    }

    #[test]
    fn serves_and_saves_only_what_it_should() {
        let root = std::env::temp_dir().join(format!("bardi-server-{}", std::process::id()));
        fs::create_dir_all(root.join("decks")).unwrap();
        fs::write(root.join("index.html"), "menu").unwrap();
        fs::write(root.join("decks/a b.html"), "one").unwrap();
        fs::write(root.join("decks/kit.js"), "kit").unwrap();
        fs::write(root.join(".secret"), "no").unwrap();
        let (tell, told) = std::sync::mpsc::channel();
        let tell = Mutex::new(tell);
        let port = start(root.clone(), move |query| tell.lock().unwrap().send(query.to_string()).unwrap()).unwrap();
        let send = |method: &str, path: &str, host: &str, extra: &str, body: &str| ask(port, &format!(
            "{method} {path} HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\nContent-Length: {}\r\n{extra}\r\n{body}", body.len()));
        let me = format!("127.0.0.1:{port}");

        assert!(send("GET", "/", &me, "", "").ends_with("menu"));
        assert!(send("GET", "/", "evil.example", "", "").starts_with("HTTP/1.1 403"));
        for path in ["/.secret", "/../Cargo.toml", "/%2e%2e/Cargo.toml", "/decks/none.html"] {
            assert!(send("GET", path, &me, "", "").starts_with("HTTP/1.1 404"), "{path}");
        }
        assert!(send("GET", "/signed-in?verifier=x", "evil.example", "", "").starts_with("HTTP/1.1 403"));
        assert!(told.try_recv().is_err());
        assert!(send("GET", "/signed-in?verifier=x", &me, "", "").starts_with("HTTP/1.1 200"));
        assert_eq!(told.recv().unwrap(), "verifier=x");
        let page = send("GET", "/decks/a%20b.html", &me, "", "");
        assert!(page.contains("default-src 'self'"));
        let version = page.lines().find_map(|l| l.strip_prefix("ETag: ")).unwrap().to_string();
        assert!(send("PUT", "/decks/a%20b.html", &me, "If-Match: \"old\"\r\n", "two").starts_with("HTTP/1.1 412"));
        assert!(send("PUT", "/decks/kit.js", &me, "", "x").starts_with("HTTP/1.1 403"));
        assert!(send("PUT", "/decks/a%20b.html", &me, &format!("If-Match: {version}\r\n"), "two").starts_with("HTTP/1.1 204"));
        assert_eq!(fs::read_to_string(root.join("decks/a b.html")).unwrap(), "two");

        // a page that is closed while it saves sends only a part: the deck stays as it is
        let version = etag(&root.join("decks/a b.html")).unwrap();
        let mut cut = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
        cut.write_all(format!("PUT /decks/a%20b.html HTTP/1.1\r\nHost: {me}\r\nIf-Match: {version}\r\nContent-Length: 9000\r\n\r\nhalf").as_bytes()).unwrap();
        cut.shutdown(std::net::Shutdown::Write).unwrap();
        let mut answer = String::new();
        let _ = cut.read_to_string(&mut answer);
        assert_eq!(fs::read_to_string(root.join("decks/a b.html")).unwrap(), "two", "{answer}");

        fs::create_dir_all(root.join("engine")).unwrap();
        fs::write(root.join("engine/kit.css"), "css").unwrap();
        fs::write(root.join("decks/a.svg"), "<svg/>").unwrap();
        *PREVIEW.lock().unwrap() = b"stranger".to_vec();
        let page = send("GET", "/opened/deck?1", &me, "", "");
        assert!(page.ends_with("stranger") && page.contains("sandbox allow-scripts") && !page.contains("default-src 'self'"));
        assert!(send("PUT", "/opened/deck", &me, "", "x").starts_with("HTTP/1.1 404"));
        assert!(send("GET", "/engine/kit.css", &me, "", "").contains("Access-Control-Allow-Origin: *"));
        assert!(!send("GET", "/decks/a%20b.html", &me, "", "").contains("Access-Control-Allow-Origin"));
        assert!(send("GET", "/decks/a.svg", &me, "", "").contains("; sandbox"));

        fs::write(root.join("decks/a.mp4"), "0123456789").unwrap();
        let clip = |range: &str| send("GET", "/decks/a.mp4", &me, range, "");
        assert!(clip("").starts_with("HTTP/1.1 200") && clip("").ends_with("\r\n\r\n0123456789"));
        let page = clip("Range: bytes=2-4\r\n");
        assert!(page.starts_with("HTTP/1.1 206") && page.contains("Content-Range: bytes 2-4/10") && page.contains("Content-Length: 3") && page.ends_with("\r\n\r\n234"), "{page}");
        assert!(clip("Range: bytes=7-\r\n").ends_with("\r\n\r\n789"));
        assert!(clip("Range: bytes=-2\r\n").ends_with("\r\n\r\n89"));
        assert!(clip("Range: bytes=0-999\r\n").contains("bytes 0-9/10"));
        assert!(clip("Range: bytes=10-\r\n").starts_with("HTTP/1.1 416"));
        assert!(clip("Range: bytes=x\r\n").starts_with("HTTP/1.1 200"));
        // videos nobody reads to the end do not stop the rest
        fs::write(root.join("decks/long.mp4"), vec![0; 20_000_000]).unwrap();
        let waiting: Vec<_> = (0..6).map(|_| {
            let mut stream = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
            stream.write_all(format!("GET /decks/long.mp4 HTTP/1.1\r\nHost: {me}\r\n\r\n").as_bytes()).unwrap();
            stream
        }).collect();
        thread::sleep(std::time::Duration::from_millis(100));
        assert!(send("GET", "/", &me, "", "").ends_with("menu"));
        drop(waiting);
        fs::remove_dir_all(root).unwrap();
    }

    /// Another program that has a file open on Windows and does not let anybody replace it, as some editors and virus scanners do.
    #[cfg(windows)]
    fn hold(file: &Path) -> fs::File {
        use std::os::windows::fs::OpenOptionsExt;
        fs::OpenOptions::new().read(true).share_mode(3).open(file).unwrap() // others may read and write, not delete
    }

    #[cfg(windows)]
    #[test]
    fn waits_for_a_deck_another_program_has_open() {
        let root = std::env::temp_dir().join(format!("bardi-held-{}", std::process::id()));
        fs::create_dir_all(root.join("decks")).unwrap();
        let deck = root.join("decks/a.html");
        fs::write(&deck, "one").unwrap();
        let port = start(root.clone(), |_| {}).unwrap();
        let put = |version: &str, body: &str| ask(port, &format!(
            "PUT /decks/a.html HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\nIf-Match: {version}\r\nContent-Length: {}\r\n\r\n{body}", body.len()));
        let now = || fs::read_to_string(&deck).unwrap();
        let clean = || !root.join("decks/a.html.tmp").exists();
        let soon = || thread::sleep(Duration::from_millis(250));

        // held for a moment: saved all the same
        let held = hold(&deck);
        thread::scope(|s| {
            s.spawn(move || { soon(); drop(held) });
            let answer = put(&etag(&deck).unwrap(), "two");
            assert!(answer.starts_with("HTTP/1.1 204"), "{answer}");
        });
        assert!(now() == "two" && clean());
        let held = hold(&deck);
        thread::scope(|s| {
            s.spawn(move || { soon(); drop(held) });
            save(&deck, b"three").unwrap();
        });
        assert!(now() == "three" && clean());

        // held all the time: the deck stays as it is, and the answer says why
        let held = hold(&deck);
        let answer = put(&etag(&deck).unwrap(), "four");
        assert!(answer.starts_with("HTTP/1.1 423"), "{answer}");
        assert!(save(&deck, b"four").is_err());
        assert!(now() == "three" && clean());
        drop(held);

        // changed by the other program meanwhile: its version stays
        let (held, version) = (hold(&deck), etag(&deck).unwrap());
        thread::scope(|s| {
            s.spawn(|| { soon(); fs::write(&deck, "theirs").unwrap(); drop(held) });
            let answer = put(&version, "mine");
            assert!(answer.starts_with("HTTP/1.1 412"), "{answer}");
        });
        assert!(now() == "theirs" && clean());
        fs::remove_dir_all(root).unwrap();
    }
}
