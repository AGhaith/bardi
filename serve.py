"""Serve Bardi on http://127.0.0.1:8765 and let the deck editor save straight into its own file.

Run it with `python3 serve.py` (on Windows, start.bat). Only this computer can reach it, and the only files it will
ever write are existing decks/*.html.
"""
import http.server
import os
import sys
import threading
import webbrowser
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parent
DECKS = ROOT / "decks"
PORT = 8765
URL = f"http://127.0.0.1:{PORT}/"
HOSTS = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}


SAVING = threading.Lock()


def etag(path):
    stat = path.stat()
    return f'"{stat.st_mtime_ns:x}-{stat.st_size:x}"'


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def deck(self):
        """The deck this request names, or None if it is anything else."""
        target = (ROOT / unquote(urlparse(self.path).path).lstrip("/")).resolve()
        return target if target.parent == DECKS and target.suffix == ".html" and target.is_file() else None

    def do_HEAD(self):
        # the editor asks which version of its deck it has open, and names it again when it saves
        target = self.deck()
        if not target:
            return super().do_HEAD()
        self.send_response(200)
        self.send_header("ETag", etag(target))
        self.end_headers()

    def end_headers(self):
        # always serve the latest saved version
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_PUT(self):
        # a website that points its own domain at 127.0.0.1 must not be able to write decks
        if self.headers.get("Host") not in HOSTS:
            self.send_error(403, "Open Bardi through " + URL)
            return
        target = self.deck()
        if not target:
            self.send_error(403, "Only existing decks/*.html files can be saved")
            return
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        with SAVING:
            # an agent or another tab changed the file since this tab loaded it: keep that version
            if self.headers.get("If-Match") != etag(target):
                self.send_error(412, "The deck changed outside this tab")
                return
            tmp = target.with_suffix(".html.tmp")
            tmp.write_bytes(body)
            os.replace(tmp, target)  # all or nothing: a crash never leaves half a file
            version = etag(target)
        self.send_response(204)
        self.send_header("ETag", version)
        self.end_headers()


def main():
    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    except OSError:
        # already running from an earlier start: just open it
        webbrowser.open(URL)
        return
    print(f"Bardi running at {URL}\nClose this window to stop.")
    webbrowser.open(URL)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    sys.exit(main())
