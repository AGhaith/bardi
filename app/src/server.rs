//! The same small server as serve.py: shows the library and lets the editor save into existing decks.
use std::{fs, io, path::{Component, Path, PathBuf}, sync::Mutex, thread, time::UNIX_EPOCH};
use tiny_http::{Header, Method, Request, Response, Server};

/// Browser storage (theme, drafts) belongs to an address, so the port should stay the same between starts.
const PORT: u16 = 8767;
static SAVING: Mutex<()> = Mutex::new(());

pub fn start(root: PathBuf) -> io::Result<u16> {
    let server = Server::http(("127.0.0.1", PORT)).or_else(|_| Server::http(("127.0.0.1", 0))).map_err(io::Error::other)?;
    let port = server.server_addr().to_ip().ok_or_else(|| io::Error::other("no address"))?.port();
    let server = std::sync::Arc::new(server);
    for _ in 0..4 {
        let (server, root) = (server.clone(), root.clone());
        thread::spawn(move || while let Ok(request) = server.recv() {
            let _ = answer(request, &root, port);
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
        "mp4" => "video/mp4",
        "json" => "application/json",
        _ => "application/octet-stream",
    }
}

fn answer(mut request: Request, root: &Path, port: u16) -> io::Result<()> {
    let fail = |request: Request, code: u16, why: &str| request.respond(Response::from_string(why).with_status_code(code));
    // a website that points its own domain at 127.0.0.1 must not be able to read or write decks
    let hosts = [format!("127.0.0.1:{port}"), format!("localhost:{port}")];
    if !asked(&request, "Host").is_some_and(|h| hosts.iter().any(|ok| ok == h)) {
        return fail(request, 403, "Open Bardi through the app");
    }
    let Some(file) = resolve(root, request.url()) else { return fail(request, 404, "Not found") };
    match request.method() {
        Method::Get | Method::Head => {
            // read under the lock, so the version sent always belongs to the content sent
            let (body, version) = {
                let _guard = SAVING.lock().unwrap_or_else(|e| e.into_inner());
                (fs::read(&file)?, etag(&file)?)
            };
            request.respond(Response::from_data(body)
                .with_header(header("Content-Type", mime(&file)))
                .with_header(header("Cache-Control", "no-store"))
                .with_header(header("ETag", &version)))
        }
        Method::Put if is_deck(root, &file) => {
            let mut body = Vec::new();
            request.as_reader().read_to_end(&mut body)?;
            let guard = SAVING.lock().unwrap_or_else(|e| e.into_inner());
            if asked(&request, "If-Match") != Some(&etag(&file)?) {
                drop(guard);
                return fail(request, 412, "The deck changed outside this tab");
            }
            replace(&file, &body)?;
            let version = etag(&file)?;
            drop(guard);
            request.respond(Response::empty(204).with_header(header("ETag", &version)))
        }
        _ => fail(request, 403, "Only existing decks/*.html files can be saved"),
    }
}

/// All or nothing: a crash never leaves half a file.
pub fn replace(file: &Path, body: &[u8]) -> io::Result<()> {
    let mut tmp = file.as_os_str().to_owned();
    tmp.push(".tmp");
    fs::write(&tmp, body)?;
    fs::rename(&tmp, file)
}

pub fn save(file: &Path, body: &[u8]) -> io::Result<()> {
    let _guard = SAVING.lock().unwrap_or_else(|e| e.into_inner());
    replace(file, body)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};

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
        let port = start(root.clone()).unwrap();
        let send = |method: &str, path: &str, host: &str, extra: &str, body: &str| ask(port, &format!(
            "{method} {path} HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\nContent-Length: {}\r\n{extra}\r\n{body}", body.len()));
        let me = format!("127.0.0.1:{port}");

        assert!(send("GET", "/", &me, "", "").ends_with("menu"));
        assert!(send("GET", "/", "evil.example", "", "").starts_with("HTTP/1.1 403"));
        for path in ["/.secret", "/../Cargo.toml", "/%2e%2e/Cargo.toml", "/decks/none.html"] {
            assert!(send("GET", path, &me, "", "").starts_with("HTTP/1.1 404"), "{path}");
        }
        let page = send("GET", "/decks/a%20b.html", &me, "", "");
        let version = page.lines().find_map(|l| l.strip_prefix("ETag: ")).unwrap().to_string();
        assert!(send("PUT", "/decks/a%20b.html", &me, "If-Match: \"old\"\r\n", "two").starts_with("HTTP/1.1 412"));
        assert!(send("PUT", "/decks/kit.js", &me, "", "x").starts_with("HTTP/1.1 403"));
        assert!(send("PUT", "/decks/a%20b.html", &me, &format!("If-Match: {version}\r\n"), "two").starts_with("HTTP/1.1 204"));
        assert_eq!(fs::read_to_string(root.join("decks/a b.html")).unwrap(), "two");
        fs::remove_dir_all(root).unwrap();
    }
}
