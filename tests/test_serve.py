"""Checks the rules for saving decks, and starting Bardi twice. Run it with `python3 tests/test_serve.py`."""
import contextlib
import http.client
import http.server
import io
import socket
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import serve  # noqa: E402


class SaveTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        serve.ROOT = Path(folder.name).resolve()
        serve.DECKS = serve.ROOT / "decks"
        serve.DECKS.mkdir()
        self.deck = serve.DECKS / "a.html"
        self.deck.write_text("first")
        (serve.ROOT / "index.html").write_text("menu")
        serve.Handler.log_message = lambda *args: None
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), serve.Handler)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        self.host = f"127.0.0.1:{server.server_port}"
        serve.HOSTS = {self.host}
        threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True).start()

    def ask(self, method, path="/decks/a.html", body=None, **headers):
        connection = http.client.HTTPConnection(self.host, timeout=5)
        self.addCleanup(connection.close)
        connection.request(method, path, body, {k.replace("_", "-"): v for k, v in headers.items()})
        response = connection.getresponse()
        response.read()
        return response.status, response.getheader("ETag")

    def test_saves_in_a_row(self):
        _, version = self.ask("GET")
        status, version = self.ask("PUT", body="second", If_Match=version)
        self.assertEqual(status, 204)
        self.assertEqual(self.ask("PUT", body="third", If_Match=version)[0], 204)
        self.assertEqual(self.deck.read_text(), "third")

    def test_half_a_save_changes_nothing(self):
        _, version = self.ask("GET")
        with socket.create_connection(self.host.split(":"), timeout=5) as cut:
            cut.sendall(f"PUT /decks/a.html HTTP/1.1\r\nHost: {self.host}\r\nIf-Match: {version}\r\nContent-Length: 9000\r\n\r\nhalf".encode())
            cut.shutdown(socket.SHUT_WR)
            self.assertIn(b" 400 ", cut.recv(200))
        self.assertEqual(self.deck.read_text(), "first")

    def test_out_of_date_tab_cannot_overwrite(self):
        _, version = self.ask("GET")
        self.deck.write_text("agent's work")
        self.assertEqual(self.ask("PUT", body="old tab", If_Match=version)[0], 412)
        self.assertEqual(self.ask("PUT", body="old tab")[0], 412)
        self.assertEqual(self.deck.read_text(), "agent's work")

    def test_sends_parts_of_a_video(self):
        (serve.DECKS / "a.mp4").write_text("0123456789")
        connection = http.client.HTTPConnection(self.host, timeout=5)
        self.addCleanup(connection.close)
        for wanted, status, body in [(None, 200, b"0123456789"), ("bytes=2-4", 206, b"234"), ("bytes=7-", 206, b"789"), ("bytes=0-99", 206, b"0123456789")]:
            connection.request("GET", "/decks/a.mp4", headers={"Range": wanted} if wanted else {})
            response = connection.getresponse()
            self.assertEqual((response.status, response.read()), (status, body))
        self.assertEqual(self.ask("GET", "/decks/a.mp4", Range="bytes=10-")[0], 416)

    def test_waits_for_a_program_that_has_the_deck_open(self):
        _, version = self.ask("GET")
        with mock.patch.object(serve.os, "replace", side_effect=[PermissionError, mock.DEFAULT], wraps=serve.os.replace):
            self.assertEqual(self.ask("PUT", body="second", If_Match=version)[0], 204)
        self.assertEqual(self.deck.read_text(), "second")

    def test_locked_deck_is_reported_and_kept(self):
        _, version = self.ask("GET")
        with mock.patch.object(serve.os, "replace", side_effect=PermissionError):
            self.assertEqual(self.ask("PUT", body="second", If_Match=version)[0], 423)
        self.assertEqual(self.deck.read_text(), "first")
        self.assertEqual(list(serve.DECKS.iterdir()), [self.deck])

    def test_full_disk_is_reported_and_the_deck_kept(self):
        _, version = self.ask("GET")
        with mock.patch.object(serve.os, "replace", side_effect=OSError(serve.errno.ENOSPC, "No space left on device")):
            self.assertEqual(self.ask("PUT", body="second", If_Match=version)[0], 507)
        self.assertEqual(self.deck.read_text(), "first")
        self.assertEqual(list(serve.DECKS.iterdir()), [self.deck])

    def test_does_not_overwrite_what_the_other_program_wrote(self):
        _, version = self.ask("GET")

        def busy(*_):
            self.deck.write_text("agent's work")
            raise PermissionError

        with mock.patch.object(serve.os, "replace", side_effect=busy):
            self.assertEqual(self.ask("PUT", body="second", If_Match=version)[0], 412)
        self.assertEqual(self.deck.read_text(), "agent's work")
        self.assertEqual(list(serve.DECKS.iterdir()), [self.deck])

    def test_only_decks_from_this_computer(self):
        self.assertEqual(self.ask("PUT", "/index.html", "x")[0], 403)
        self.assertEqual(self.ask("PUT", "/decks/new.html", "x")[0], 403)
        _, version = self.ask("GET")
        self.assertEqual(self.ask("PUT", body="x", If_Match=version, Host="evil.example")[0], 403)
        self.assertEqual(self.deck.read_text(), "first")


class StartTest(unittest.TestCase):
    def test_second_start_only_opens_the_browser(self):
        with socket.socket() as free:
            free.bind(("127.0.0.1", 0))
            port = free.getsockname()[1]
        running = []

        def serve_forever(server):
            self.addCleanup(server.server_close)
            running.append(server)
            if len(running) == 1:
                serve.main()  # start again while the first one still holds the port

        with (mock.patch.object(serve, "PORT", port), mock.patch.object(serve.webbrowser, "open") as browser,
              mock.patch.object(http.server.ThreadingHTTPServer, "serve_forever", serve_forever),
              contextlib.redirect_stdout(io.StringIO())):
            serve.main()
        self.assertEqual(len(running), 1)
        self.assertEqual(browser.call_count, 2)


if __name__ == "__main__":
    unittest.main()
