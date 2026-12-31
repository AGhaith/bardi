"""Serve Bardi on http://127.0.0.1:8765 and let the deck editor save straight into its own file.

Run it with `python3 serve.py` (on Windows, start.bat). Only this computer can reach it, and the only files it will
ever write are existing decks/*.html.
"""
import errno
import http.server
import os
import re
import sys
import threading
import time
import webbrowser
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parent
DECKS = ROOT / "decks"
PORT = 8765
URL = f"http://127.0.0.1:{PORT}/"
HOSTS = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}


SAVING = threading.Lock()


def etag(stat):
    return f'"{stat.st_mtime_ns:x}-{stat.st_size:x}"'


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def deck(self):
        """The deck this request names, or None if it is anything else."""
        target = (ROOT / unquote(urlparse(self.path).path).lstrip("/")).resolve()
        return target if target.parent == DECKS and target.suffix == ".html" and target.is_file() else None

    def do_GET(self):
        # a deck comes with its version, which the editor names again when it saves
        target = self.deck()
        if not target:
            return self.send_part() or super().do_GET()
        with target.open("rb") as file:
            version = etag(os.fstat(file.fileno()))  # of the file being sent, even if it is replaced meanwhile
            body = file.read()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("ETag", version)
        self.end_headers()
        self.wfile.write(body)

    def send_part(self):
        """Send the part of a file a video player asks for. Without it, jumping inside a video fails."""
        wanted = re.fullmatch(r"bytes=(\d+)-(\d*)", self.headers.get("Range", ""))
        path = Path(self.translate_path(self.path))
        if not wanted or not path.is_file():
            return False
        with path.open("rb") as file:
            size = os.fstat(file.fileno()).st_size
            first, last = int(wanted[1]), min(int(wanted[2] or size), size - 1)
            if first > last:
                self.send_error(416)
                return True
            self.send_response(206)
            self.send_header("Content-Type", self.guess_type(str(path)))
            self.send_header("Content-Range", f"bytes {first}-{last}/{size}")
            self.send_header("Content-Length", str(last - first + 1))
            self.end_headers()
            file.seek(first)
            left = last - first + 1
            while left and (piece := file.read(min(left, 1 << 16))):
                self.wfile.write(piece)
                left -= len(piece)
        return True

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
        length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(length)
        if len(body) < length:  # the page was closed while it sent this: half a deck must not replace a whole one
            self.send_error(400, "Only a part of the deck arrived")
            return
        with SAVING:
            tmp = target.with_suffix(".html.tmp")
            try:
                for wait in (.1, .2, .3, .4, 0):
                    # an agent or another tab changed the file since this tab loaded it: keep that version
                    if self.headers.get("If-Match") != etag(target.stat()):
                        self.send_error(412, "The deck changed outside this tab")
                        return
                    try:
                        tmp.write_bytes(body)
                        os.replace(tmp, target)  # all or nothing: a crash never leaves half a file
                        break
                    except PermissionError:  # Windows: another program has the deck open, often only for a moment
                        time.sleep(wait)
                else:
                    self.send_error(423, "The deck is open in another program or read-only")
                    return
            except OSError as why:
                if why.errno != errno.ENOSPC:
                    raise
                self.send_error(507, "The disk is full")
                return
            finally:
                tmp.unlink(missing_ok=True)
            version = etag(target.stat())
        self.send_response(204)
        self.send_header("ETag", version)
        self.end_headers()


class Server(http.server.ThreadingHTTPServer):
    # on Windows, reusing the address lets a second start share the port instead of failing
    allow_reuse_address = os.name != "nt"


def main():
    try:
        server = Server(("127.0.0.1", PORT), Handler)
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
